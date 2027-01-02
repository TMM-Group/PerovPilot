"""Opt-in local job runner for a single trusted researcher. All commands come from disk."""

import os
import secrets
import shutil
import signal
import stat
import subprocess
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from .compute_inputs import ELEMENTS, prepare

MAX_RESULT = 128 * 1024**2
VASP_OUTPUTS = ("OUTCAR", "vasprun.xml", "CONTCAR", "DOSCAR", "EIGENVAL", "OSZICAR")


class Strict(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")


class Profile(Strict):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,48}$")
    label: str = Field(min_length=1, max_length=80)
    engine: Literal["vasp", "mace", "nep"]
    device: Literal["cpu", "gpu"]
    timeout_s: int = Field(default=3600, ge=1, le=604800)
    threads: int = Field(default=1, ge=1, le=256)
    soc: bool = False
    command: list[str] = Field(default_factory=list, max_length=64)
    potcars: dict[str, str] = Field(default_factory=dict)
    python: str = ""
    model: str = ""

    def argv(self):
        if self.engine == "vasp":
            return self.command
        worker = str(Path(__file__).with_name("mlip_singlepoint.py").resolve())
        return [self.python, "-I", worker, self.engine, self.device, self.model]

    def environment(self):
        # No API keys, model endpoints, untrusted Python paths or proxy credentials.
        keep = ("PATH", "HOME", "LANG", "LD_LIBRARY_PATH", "CUDA_HOME", "CUDA_VISIBLE_DEVICES", "TMPDIR")
        env = {name: os.environ[name] for name in keep if name in os.environ}
        if self.device == "cpu":
            env["CUDA_VISIBLE_DEVICES"] = ""
        for name in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
            env[name] = str(self.threads)
        return env

    def valid(self):
        if self.engine == "vasp":
            if not self.command or not self.potcars or self.model or self.python or not self.potcars.keys() <= ELEMENTS:
                return False
            inputs = list(self.potcars.values())
        else:
            if self.soc or self.command or self.potcars or (self.engine == "nep" and self.device != "cpu"):
                return False
            inputs = [self.model]
        exe = Path(self.argv()[0])
        return (exe.is_absolute() and exe.is_file() and os.access(exe, os.X_OK)
                and all(Path(p).is_absolute() and Path(p).is_file() and os.access(p, os.R_OK) for p in inputs))


class Config(Strict):
    directory: str
    profiles: list[Profile] = Field(min_length=1, max_length=32)


class Submission(Strict):
    profile: str = Field(max_length=48)
    confirmed: bool
    files: dict[str, str] = Field(min_length=1, max_length=3)


def private(path, *, directory=False):
    info = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    return path.is_absolute() and kind(info.st_mode) and info.st_uid == os.getuid() and not info.st_mode & 0o077


def open_result(directory, name):
    """Use the same open descriptor for checks and download, including a post-run recheck."""
    folder = os.open(directory, os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY)
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
    finally:
        os.close(folder)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or not info.st_size or info.st_nlink != 1:
            raise OSError()
        return os.fdopen(fd, "rb"), info.st_size
    except OSError:
        os.close(fd)
        raise


@dataclass
class Run:
    profile: Profile
    directory: Path
    process: subprocess.Popen
    status: str = "running"
    detail: str = ""
    files: tuple = ()
    skipped: tuple = ()
    stop: bool = False

    def report(self):
        return dict(id=self.directory.name, profile=self.profile.id, status=self.status, detail=self.detail,
                    files=self.files, skipped=self.skipped)

    def results(self):
        names = VASP_OUTPUTS if self.profile.engine == "vasp" else [self.profile.engine + ".json"]
        for name in names:
            try:
                data, length = open_result(self.directory, name)
                data.close()
            except OSError:
                continue
            if length <= MAX_RESULT:
                self.files += (name,)
            else:
                self.skipped += (name,)

    def kill(self):
        if self.process.poll() is None:
            try:
                os.killpg(self.process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass


class JobManager:
    def __init__(self, config=None, error=False):
        self.error = error
        self.profiles = {}
        self.lock = threading.Lock()
        self.active = None
        self.history = {}
        if config:
            self.directory = Path(config.directory)
            self.profiles = {p.id: p for p in config.profiles}

    @classmethod
    def load(cls):
        filename = os.getenv("PEROVPILOT_COMPUTE")
        if not filename:
            return cls()
        try:
            path = Path(filename)
            if os.name != "posix" or not private(path) or path.stat().st_size > 65536:
                return cls(error=True)
            cfg = Config.model_validate_json(path.read_bytes())
            if (not private(Path(cfg.directory), directory=True)
                    or len({p.id for p in cfg.profiles}) != len(cfg.profiles)
                    or not all(p.valid() for p in cfg.profiles)):
                return cls(error=True)
            return cls(cfg)
        except (OSError, ValueError, RecursionError):
            return cls(error=True)

    def inventory(self):
        public = {"id", "label", "engine", "device", "soc", "timeout_s", "threads"}
        return {"profiles": [p.model_dump(include=public) for p in self.profiles.values()], "error": self.error}

    def submit(self, body):
        profile = self.profiles.get(body.profile)
        if not body.confirmed or not profile:
            raise HTTPException(422, "Confirm an enabled local compute profile.")
        with self.lock:
            if self.active:
                raise HTTPException(409, "Another local job is still running.")
            directory = self.directory / secrets.token_hex(16)
            try:
                directory.mkdir(mode=0o700)
            except OSError:
                raise HTTPException(503, "Check the local job directory.") from None
            try:
                prepare(directory, body.files, profile)
                with (directory / "run.log").open("xb") as log:
                    proc = subprocess.Popen(profile.argv(), cwd=directory, start_new_session=True,
                                            stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                                            env=profile.environment(), umask=0o077)
            except (HTTPException, OSError, ValueError) as error:
                shutil.rmtree(directory, ignore_errors=True)
                if isinstance(error, HTTPException):
                    raise
                raise HTTPException(422, "Check local inputs and the compute profile.") from None
            job = Run(profile, directory, proc)
            worker = threading.Thread(target=self._watch, args=(job,), daemon=True)
            try:
                worker.start()
            except RuntimeError:
                job.kill()
                proc.wait()
                raise HTTPException(503, "Cannot start local supervisor.") from None
            self.active = job, worker
            self.history[directory.name] = job
            if len(self.history) > 32:
                self.history.pop(next(iter(self.history)))
            return job.report()

    def _watch(self, job):
        timed_out = False
        try:
            job.process.wait(timeout=job.profile.timeout_s)
        except subprocess.TimeoutExpired:
            timed_out = True
            job.kill()
            job.process.wait()
        with self.lock:
            if job.stop:
                job.status = "cancelled"
            elif timed_out:
                job.status = "timeout"
            elif job.process.returncode:
                job.status = "failed"
                job.detail = "Check run.log in your private job directory."
            else:
                job.results()
                job.status = "completed" if job.files or job.skipped else "failed"
                if job.status == "failed":
                    job.detail = "No expected output. Check the local run.log."
            self.active = None

    def close(self):
        with self.lock:
            if not self.active:
                return
            job, worker = self.active
            job.stop = True
            job.kill()
        worker.join(timeout=5)

    def inspect(self, job_id, cancel=False):
        with self.lock:
            job = self.history.get(job_id)
            if job is None:
                raise HTTPException(404, "Unknown or expired local job.")
            if cancel and job.status == "running" and job.process.poll() is None:
                job.stop = True
                job.kill()
            return job.report()


manager = JobManager.load()


def same_origin(request: Request):
    # Do not extend the general API's Vite CORS exception to local process access.
    host = request.headers.get("host", "").lower()
    origin = request.headers.get("origin")
    if (host not in {"127.0.0.1:8765", "localhost:8765", "[::1]:8765"}
            or request.client is None or request.client.host not in {"127.0.0.1", "::1", "testclient"}
            or request.headers.get("sec-fetch-site", "same-origin") != "same-origin"
            or ((request.method == "POST" or origin is not None) and origin != f"http://{host}")):
        raise HTTPException(403, "Open the local PerovPilot service on port 8765.")


router = APIRouter(prefix="/api/jobs", dependencies=[Depends(same_origin)])


@router.post("", status_code=202)
async def submit(request: Request):
    if not manager.profiles:
        raise HTTPException(503, "Local compute profiles are disabled.")
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise HTTPException(422, "Expected JSON.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 1024**2:
            raise HTTPException(413, "Local job inputs exceed 1 MiB.")
        data.extend(chunk)
    try:
        body = Submission.model_validate_json(data)
    except ValidationError:
        raise HTTPException(422, "Check the local job request.") from None
    return await run_in_threadpool(manager.submit, body)


@router.get("/{job_id}")
def status(job_id: str):
    return manager.inspect(job_id)


@router.post("/{job_id}/cancel")
def cancel(job_id: str):
    return manager.inspect(job_id, cancel=True)


@router.get("/{job_id}/files/{name}")
def download(job_id: str, name: str):
    if name not in manager.inspect(job_id)["files"]:
        raise HTTPException(404, "No such result.")
    try:
        data, size = open_result(manager.directory / job_id, name)
    except OSError:
        raise HTTPException(404, "Result unavailable.") from None
    if size > MAX_RESULT:
        data.close()
        raise HTTPException(413, "Use the file on disk.")

    def chunks():
        remaining = size
        with data:
            while remaining and (chunk := data.read(min(remaining, 256 * 1024))):
                remaining -= len(chunk)
                yield chunk

    return StreamingResponse(chunks(), media_type="application/octet-stream",
                             headers={"Content-Disposition": f'attachment; filename="{name}"',
                                      "Content-Length": str(size)})
