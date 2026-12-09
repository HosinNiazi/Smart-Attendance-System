-- Calibrate the default face-match threshold.
--
-- Real-photo evaluation of the Phase 2 snapshot pipeline showed genuine
-- same-person pairs topping out at ~0.333 while the closest impostor pair was
-- ~0.491. The previous default (0.54) left room for a tampered client to slip
-- an impostor through; 0.46 keeps every genuine pair accepted on that sample
-- and closes that gap.
--
-- The data update only touches rows that still carry the old fixed default;
-- a faculty that explicitly picked another value keeps it.

ALTER TABLE organization_settings
  ALTER COLUMN face_match_distance SET DEFAULT 0.46;

UPDATE organization_settings
   SET face_match_distance = 0.46,
       updated_at = now()
 WHERE face_match_distance = 0.54;
