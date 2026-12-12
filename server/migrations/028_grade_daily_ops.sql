-- 028 daily grade operations
--
-- Package 2 of the grades roadmap:
--   * an attendance-derived grade component (`grade_items.source = 'attendance'`)
--     must also be allowed to write score rows
--   * the score history trail gets a dedicated "attendance" action so automatic
--     syncs are distinguishable from exam imports.
--
-- `migrate.js` re-runs every file on every run, so every statement below must be
-- idempotent.

/* ------------------- attendance as a student-grade source ------------------ */

DO $$
DECLARE
  con RECORD;
  def TEXT;
BEGIN
  FOR con IN
    SELECT conname, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
     WHERE conrelid = 'student_grades'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ~ 'source'
  LOOP
    IF position('attendance' IN con.def) = 0 THEN
      EXECUTE format('ALTER TABLE student_grades DROP CONSTRAINT %I', con.conname);
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'student_grades'::regclass
       AND conname = 'student_grades_source_check'
  ) THEN
    ALTER TABLE student_grades
      ADD CONSTRAINT student_grades_source_check
      CHECK (source IN ('manual', 'exam', 'import', 'attendance'));
  END IF;
END $$;

/* --------------------- attendance action in score history ------------------ */

DO $$
DECLARE
  con RECORD;
  def TEXT;
BEGIN
  FOR con IN
    SELECT conname, pg_get_constraintdef(oid) AS def
      FROM pg_constraint
     WHERE conrelid = 'grade_score_history'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) ~ 'action'
  LOOP
    IF position('attendance' IN con.def) = 0 THEN
      EXECUTE format('ALTER TABLE grade_score_history DROP CONSTRAINT %I', con.conname);
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'grade_score_history'::regclass
       AND conname = 'grade_score_history_action_check'
  ) THEN
    ALTER TABLE grade_score_history
      ADD CONSTRAINT grade_score_history_action_check
      CHECK (action IN ('save', 'clear', 'import', 'attendance'));
  END IF;
END $$;
