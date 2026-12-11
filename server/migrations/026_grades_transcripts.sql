-- 026 grades & transcripts
--
-- Professional transcript support:
--   * academic terms (schools and faculties alike)
--   * credits / passing score / level on a course
--   * weighted grade components (midterm, final, project, homework, ...)
--   * one score row per student per component (missing row = "تعیین‌نشده")
--   * a grade sheet per course/term with an explicit approval workflow
--   * published, signed, immutable transcript snapshots with a public
--     verification code.
--
-- `migrate.js` re-runs every file on every run, so every statement below must be
-- idempotent.

CREATE TABLE IF NOT EXISTS academic_terms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'faculty' CHECK (level IN ('school', 'faculty')),
  starts_on DATE,
  ends_on DATE,
  is_current BOOLEAN NOT NULL DEFAULT false,
  is_closed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code)
);

CREATE INDEX IF NOT EXISTS academic_terms_org_idx
  ON academic_terms (organization_id, is_current DESC, code DESC);

ALTER TABLE courses
  ADD COLUMN IF NOT EXISTS term_id UUID REFERENCES academic_terms(id) ON DELETE SET NULL;
ALTER TABLE courses
  ADD COLUMN IF NOT EXISTS credits NUMERIC(4,2) NOT NULL DEFAULT 3;
ALTER TABLE courses
  ADD COLUMN IF NOT EXISTS passing_score NUMERIC(4,2) NOT NULL DEFAULT 10;
ALTER TABLE courses
  ADD COLUMN IF NOT EXISTS level TEXT NOT NULL DEFAULT 'faculty';

CREATE INDEX IF NOT EXISTS courses_term_idx
  ON courses (organization_id, term_id);

-- A course code/title is unique inside a term, not inside the whole faculty.
-- The old constraints made it impossible to offer the same course in two terms.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'courses'::regclass
       AND conname = 'courses_organization_id_code_key'
  ) THEN
    ALTER TABLE courses DROP CONSTRAINT courses_organization_id_code_key;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'courses'::regclass
       AND conname = 'courses_organization_id_title_key'
  ) THEN
    ALTER TABLE courses DROP CONSTRAINT courses_organization_id_title_key;
  END IF;
END $$;

-- term_id may be NULL for legacy courses, hence COALESCE with a sentinel so the
-- index also protects unassigned rows.
CREATE UNIQUE INDEX IF NOT EXISTS courses_org_term_code_uidx
  ON courses (
    organization_id,
    COALESCE(term_id, '00000000-0000-0000-0000-000000000000'::uuid),
    code
  );
CREATE UNIQUE INDEX IF NOT EXISTS courses_org_term_title_uidx
  ON courses (
    organization_id,
    COALESCE(term_id, '00000000-0000-0000-0000-000000000000'::uuid),
    title
  );

CREATE TABLE IF NOT EXISTS grade_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other'
    CHECK (kind IN ('midterm','final','project','homework','quiz','lab','participation','other')),
  weight NUMERIC(5,2) NOT NULL CHECK (weight > 0 AND weight <= 100),
  max_score NUMERIC(6,2) NOT NULL DEFAULT 20 CHECK (max_score > 0),
  position INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual','exam','attendance')),
  exam_id UUID REFERENCES exams(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, title)
);

CREATE INDEX IF NOT EXISTS grade_items_course_idx
  ON grade_items (course_id, position, created_at);

CREATE TABLE IF NOT EXISTS student_grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  grade_item_id UUID NOT NULL REFERENCES grade_items(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  score NUMERIC(6,2) NOT NULL CHECK (score >= 0),
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual','exam','import')),
  -- Exam scores arrive automatically; the teacher must explicitly confirm them
  -- before the sheet can be submitted. Manually entered scores are confirmed.
  confirmed_by_teacher BOOLEAN NOT NULL DEFAULT true,
  entered_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (grade_item_id, student_id)
);

CREATE INDEX IF NOT EXISTS student_grades_student_idx
  ON student_grades (student_id, organization_id);

CREATE TABLE IF NOT EXISTS grade_sheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  term_id UUID REFERENCES academic_terms(id) ON DELETE SET NULL,
  teacher_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','submitted','approved','rejected','published')),
  submitted_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  -- When an admin wants the teacher to change a submitted/approved sheet they
  -- must explain why. The teacher sees the explanation and acknowledges it
  -- before the sheet can be submitted again.
  change_request TEXT,
  change_requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  change_requested_at TIMESTAMPTZ,
  teacher_change_ack_by UUID REFERENCES users(id) ON DELETE SET NULL,
  teacher_change_ack_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1,
  snapshot JSONB,
  signature TEXT,
  verification_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS grade_sheets_course_term_uidx
  ON grade_sheets (
    course_id,
    COALESCE(term_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );
CREATE INDEX IF NOT EXISTS grade_sheets_status_idx
  ON grade_sheets (organization_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS transcripts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  term_id UUID NOT NULL REFERENCES academic_terms(id) ON DELETE CASCADE,
  payload JSONB NOT NULL,
  signature TEXT NOT NULL,
  verification_code TEXT NOT NULL UNIQUE,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  issued_by UUID REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (student_id, term_id)
);

CREATE INDEX IF NOT EXISTS transcripts_org_idx
  ON transcripts (organization_id, issued_at DESC);

-- Optional seal / signature image and public verification base URL live in the
-- existing settings table; no new columns are required because settings already
-- stores a JSON payload. Nothing else to do here.
