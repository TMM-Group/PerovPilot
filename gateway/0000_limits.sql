CREATE TABLE pilot_limits (
  day INTEGER NOT NULL,
  visitor TEXT NOT NULL,
  hits INTEGER NOT NULL,
  last_ms INTEGER NOT NULL,
  PRIMARY KEY (day, visitor)
);
