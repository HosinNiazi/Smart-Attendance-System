// Gradebook, approval workflow and transcript API.
//
// Registered from server.js so it can reuse the existing auth/permission
// middleware. Every handler is scoped to one organization and, for teachers, to
// the courses they own.
import {
  computeCourseAverage,
  computeGpa,
  histogram,
  itemAnalysis,
  mean,
  median,
  passRate,
  percentileRank,
  recommendations,
  riskIndex,
  stdDev,
  trendLabel,
  trendSlope,
  validateWeights,
} from "./grades.js";
import {
  canonicalize,
  makeVerificationCode,
  signPayload,
} from "./transcriptSignature.js";

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const GRADE_KINDS = [
  "midterm",
  "final",
  "project",
  "homework",
  "quiz",
  "lab",
  "participation",
  "other",
];

function isTeacher(req) {
  return req.user.role === "teacher";
}

function mapItem(row) {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    weight: Number(row.weight),
    maxScore: Number(row.max_score),
    position: row.position,
    source: row.source,
    examId: row.exam_id,
  };
}

function mapSheet(row) {
  return {
    id: row.id,
    status: row.status,
    version: row.version,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    rejectionReason: row.rejection_reason,
    changeRequest: row.change_request,
    changeRequestedAt: row.change_requested_at,
    teacherChangeAckAt: row.teacher_change_ack_at,
    publishedAt: row.published_at,
    verificationCode: row.verification_code,
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

export function registerGradeRoutes(app, deps) {
  const {
    pool,
    withTransaction,
    audit,
    authorize,
    asyncRoute,
    validate,
    z,
    findStudentByUserId,
    notifyUsers,
    adminUserIds,
    studentUserIds,
    studentCourseIds,
    signingKey,
    publicBaseUrl,
  } = deps;

  const id = z.string().uuid();

  const termDatesValid = (value) =>
    !value.startsOn || !value.endsOn || value.startsOn <= value.endsOn;
  const termSchema = z
    .object({
      code: z.string().trim().min(1).max(30),
      title: z.string().trim().min(2).max(120),
      level: z.enum(["school", "faculty"]).default("faculty"),
      startsOn: z.string().date().nullable().optional(),
      endsOn: z.string().date().nullable().optional(),
      isCurrent: z.boolean().optional(),
    })
    .refine(termDatesValid, {
      message: "تاریخ پایان ترم نمی‌تواند قبل از تاریخ شروع آن باشد.",
    });
  // No defaults on purpose: `.partial()` keeps inner defaults in Zod, which used
  // to reset a school term to "faculty" whenever only its status changed.
  const termPatchSchema = z
    .object({
      code: z.string().trim().min(1).max(30).optional(),
      title: z.string().trim().min(2).max(120).optional(),
      level: z.enum(["school", "faculty"]).optional(),
      startsOn: z.string().date().nullable().optional(),
      endsOn: z.string().date().nullable().optional(),
      isCurrent: z.boolean().optional(),
      isClosed: z.boolean().optional(),
    })
    .refine(termDatesValid, {
      message: "تاریخ پایان ترم نمی‌تواند قبل از تاریخ شروع آن باشد.",
    });

  const itemSchema = z.object({
    id: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(120),
    kind: z.enum(GRADE_KINDS).default("other"),
    weight: z.coerce.number().positive().max(100),
    maxScore: z.coerce.number().positive().max(1000).default(20),
    source: z.enum(["manual", "exam", "attendance"]).default("manual"),
    examId: z.string().uuid().nullable().optional(),
  });
  const itemsSchema = z.object({
    courseId: id,
    items: z.array(itemSchema).min(1).max(50),
  });
  const scoresSchema = z.object({
    scores: z
      .array(
        z.object({
          studentId: id,
          itemId: id,
          score: z.coerce.number().min(0).max(1000),
        }),
      )
      .max(5000),
  });
  const reasonSchema = z.object({
    reason: z.string().trim().min(5).max(2000),
  });
  const examImportSchema = z.object({
    examId: id,
    itemId: id,
  });

  async function loadCourse(req, courseId) {
    if (!courseId) throw httpError(422, "شناسهٔ درس لازم است.");
    const { rows } = await pool.query(
      `SELECT c.*, t.title AS term_title, t.code AS term_code
         FROM courses c
         LEFT JOIN academic_terms t ON t.id = c.term_id
        WHERE c.organization_id = $1 AND c.id = $2`,
      [req.user.org, courseId],
    );
    const course = rows[0];
    if (!course) throw httpError(404, "درس پیدا نشد.");
    if (isTeacher(req) && course.teacher_user_id !== req.user.sub)
      throw httpError(403, "این درس به شما تخصیص نیافته است.");
    return course;
  }

  async function loadSheetRow(client, sheetId, orgId) {
    const { rows } = await client.query(
      `SELECT * FROM grade_sheets WHERE id = $1 AND organization_id = $2`,
      [sheetId, orgId],
    );
    if (!rows[0]) throw httpError(404, "برگهٔ نمره پیدا نشد.");
    return rows[0];
  }

  async function assertSheetCourseAccess(req, sheetRow) {
    const course = await loadCourse(req, sheetRow.course_id);
    return course;
  }

  async function ensureSheet(client, course) {
    await client.query(
      `INSERT INTO grade_sheets (organization_id, course_id, term_id, teacher_user_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [course.organization_id, course.id, course.term_id, course.teacher_user_id],
    );
    const { rows } = await client.query(
      `SELECT * FROM grade_sheets
        WHERE course_id = $1
          AND COALESCE(term_id, '00000000-0000-0000-0000-000000000000'::uuid)
              = COALESCE($2::uuid, '00000000-0000-0000-0000-000000000000'::uuid)`,
      [course.id, course.term_id],
    );
    return rows[0];
  }

  async function loadSheetDetail(sheetRow, course) {
    const [{ rows: itemRows }, { rows: studentRows }, { rows: scoreRows }, { rows: examRows }] =
      await Promise.all([
        pool.query(
          `SELECT * FROM grade_items WHERE course_id = $1 ORDER BY position, created_at`,
          [course.id],
        ),
        pool.query(
          `SELECT st.id, st.student_number, st.full_name, st.major
             FROM course_students cs
             JOIN students st ON st.id = cs.student_id
            WHERE cs.course_id = $1
            ORDER BY st.full_name`,
          [course.id],
        ),
        pool.query(
          `SELECT sg.grade_item_id, sg.student_id, sg.score,
                  sg.confirmed_by_teacher, sg.source
             FROM student_grades sg
             JOIN grade_items gi ON gi.id = sg.grade_item_id
            WHERE gi.course_id = $1`,
          [course.id],
        ),
        pool.query(
          `SELECT id, title FROM exams WHERE course_id = $1 ORDER BY available_from DESC`,
          [course.id],
        ),
      ]);

    const items = itemRows.map(mapItem);
    const scoreMap = {};
    const scores = scoreRows.map((row) => {
      scoreMap[row.student_id] = scoreMap[row.student_id] || {};
      scoreMap[row.student_id][row.grade_item_id] = Number(row.score);
      return {
        studentId: row.student_id,
        itemId: row.grade_item_id,
        score: Number(row.score),
        confirmed: row.confirmed_by_teacher === true,
        source: row.source,
      };
    });

    const computed = studentRows.map((student) => {
      const result = computeCourseAverage(items, scoreMap[student.id] || {});
      return {
        studentId: student.id,
        average: result.average,
        partialAverage: result.partialAverage,
        completed: result.completed,
        total: result.total,
        missing: result.missing,
      };
    });

    return {
      sheet: mapSheet(sheetRow),
      course: {
        id: course.id,
        code: course.code,
        title: course.title,
        credits: Number(course.credits),
        passingScore: Number(course.passing_score),
        level: course.level,
        teacherName: course.teacher_name,
        teacherUserId: course.teacher_user_id,
        termId: course.term_id,
        termTitle: course.term_title,
        termCode: course.term_code,
      },
      items,
      students: studentRows.map((row) => ({
        id: row.id,
        studentNumber: row.student_number,
        fullName: row.full_name,
        major: row.major,
      })),
      scores,
      computed,
      exams: examRows,
    };
  }

  /**
   * Append one row to the score audit trail. Called inside the same transaction
   * as the write so a score can never change without a matching history entry.
   */
  async function recordScoreHistory(
    client,
    {
      orgId,
      courseId,
      itemId,
      itemTitle,
      studentId,
      studentName,
      oldScore,
      newScore,
      action,
      userId,
    },
  ) {
    // Unchanged manual saves (same value) are not interesting, but clears must
    // always be recorded.
    if (
      action === "save" &&
      oldScore !== null &&
      oldScore !== undefined &&
      Number(oldScore) === Number(newScore)
    )
      return;
    await client.query(
      `INSERT INTO grade_score_history
         (organization_id, course_id, grade_item_id, student_id, item_title,
          student_name, old_score, new_score, action, changed_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        orgId,
        courseId,
        itemId || null,
        studentId || null,
        itemTitle || null,
        studentName || null,
        oldScore === null || oldScore === undefined ? null : Number(oldScore),
        newScore === null || newScore === undefined ? null : Number(newScore),
        action,
        userId || null,
      ],
    );
  }

  /* ------------------------------- terms ---------------------------------- */

  app.get(
    "/api/academic-terms",
    authorize("admin", "teacher", "student"),
    asyncRoute(async (req, res) => {
      const { rows } = await pool.query(
        `SELECT id, code, title, level, starts_on AS "startsOn",
                ends_on AS "endsOn", is_current AS "isCurrent",
                is_closed AS "isClosed"
           FROM academic_terms
          WHERE organization_id = $1
          ORDER BY is_current DESC, code DESC`,
        [req.user.org],
      );
      res.json({ terms: rows });
    }),
  );

  app.post(
    "/api/academic-terms",
    authorize("admin"),
    validate(termSchema),
    asyncRoute(async (req, res) => {
      const body = req.body;
      const term = await withTransaction(async (client) => {
        const { rows: duplicate } = await client.query(
          `SELECT 1 FROM academic_terms
            WHERE organization_id = $1 AND lower(code) = lower($2)`,
          [req.user.org, body.code],
        );
        if (duplicate[0])
          throw httpError(409, "ترمی با این کد در این سازمان ثبت شده است.");
        if (body.isCurrent)
          await client.query(
            `UPDATE academic_terms SET is_current = false WHERE organization_id = $1`,
            [req.user.org],
          );
        const { rows } = await client.query(
          `INSERT INTO academic_terms
             (organization_id, code, title, level, starts_on, ends_on, is_current)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           RETURNING id, code, title, level, is_current AS "isCurrent"`,
          [
            req.user.org,
            body.code,
            body.title,
            body.level,
            body.startsOn || null,
            body.endsOn || null,
            body.isCurrent === true,
          ],
        );
        await audit(client, req.user.org, req.user.sub, "create", "academic_term", rows[0].id, {
          code: body.code,
        });
        return rows[0];
      });
      res.status(201).json(term);
    }),
  );

  app.patch(
    "/api/academic-terms/:termId",
    authorize("admin"),
    validate(termPatchSchema),
    asyncRoute(async (req, res) => {
      const body = req.body;
      const term = await withTransaction(async (client) => {
        const { rows: existing } = await client.query(
          `SELECT * FROM academic_terms WHERE id = $1 AND organization_id = $2`,
          [req.params.termId, req.user.org],
        );
        if (!existing[0]) throw httpError(404, "ترم پیدا نشد.");
        const current = existing[0];

        if (body.code !== undefined) {
          const { rows: duplicate } = await client.query(
            `SELECT 1 FROM academic_terms
              WHERE organization_id = $1 AND lower(code) = lower($2) AND id <> $3`,
            [req.user.org, body.code, current.id],
          );
          if (duplicate[0])
            throw httpError(409, "ترمی با این کد در این سازمان ثبت شده است.");
        }

        const startsOn =
          body.startsOn === undefined ? current.starts_on : body.startsOn;
        const endsOn = body.endsOn === undefined ? current.ends_on : body.endsOn;
        if (startsOn && endsOn && String(endsOn) < String(startsOn))
          throw httpError(
            422,
            "تاریخ پایان ترم نمی‌تواند قبل از تاریخ شروع آن باشد.",
          );

        const willClose = body.isClosed === true;
        const willBeCurrent =
          body.isCurrent === undefined ? current.is_current : body.isCurrent === true;
        if (willBeCurrent && (willClose || (body.isClosed === undefined && current.is_closed)))
          throw httpError(409, "ترم بسته‌شده را نمی‌توان جاری کرد.");
        if (willBeCurrent)
          await client.query(
            `UPDATE academic_terms SET is_current = false
              WHERE organization_id = $1 AND id <> $2`,
            [req.user.org, current.id],
          );

        // Closing a term always removes its "current" flag.
        if (willClose)
          await client.query(
            `UPDATE academic_terms SET is_current = false
              WHERE organization_id = $1 AND id = $2`,
            [req.user.org, current.id],
          );
        const patch = willClose
          ? { ...body, isCurrent: false }
          : body;
        const fields = {
          code: "code",
          title: "title",
          level: "level",
          startsOn: "starts_on",
          endsOn: "ends_on",
          isCurrent: "is_current",
          isClosed: "is_closed",
        };
        const assignments = [];
        const values = [req.params.termId, req.user.org];
        for (const [key, column] of Object.entries(fields)) {
          if (patch[key] === undefined) continue;
          values.push(patch[key] === "" ? null : patch[key]);
          assignments.push(`${column} = $${values.length}`);
        }
        if (!assignments.length) throw httpError(422, "تغییری ارسال نشده است.");
        const { rows } = await client.query(
          `UPDATE academic_terms SET ${assignments.join(", ")}
            WHERE id = $1 AND organization_id = $2
            RETURNING id, code, title, level, is_current AS "isCurrent", is_closed AS "isClosed"`,
          values,
        );
        await audit(client, req.user.org, req.user.sub, "update", "academic_term", rows[0].id, {});
        return rows[0];
      });
      res.json(term);
    }),
  );

  /* ----------------------- bulk term assignment/copy ----------------------- */

  // Moving a whole term's courses or copying them into a new term is a common
  // start-of-term chore. These endpoints are deliberately guarded: a course that
  // already has grades or a locked grade sheet is never moved silently.
  const bulkTermSchema = z
    .object({
      action: z.enum(["assign", "copy"]),
      termId: id,
      sourceTermId: id.optional(),
      courseIds: z.array(id).max(500).optional(),
    })
    .refine((body) => body.action !== "copy" || Boolean(body.sourceTermId), {
      message: "برای کپی ترم، ترم مبدأ لازم است.",
    })
    .refine((body) => body.action !== "assign" || (body.courseIds || []).length > 0, {
      message: "حداقل یک درس برای انتساب انتخاب کنید.",
    });

  async function assertOpenTerm(client, orgId, termId) {
    const { rows } = await client.query(
      `SELECT id, title, is_closed FROM academic_terms WHERE id = $1 AND organization_id = $2`,
      [termId, orgId],
    );
    if (!rows[0]) throw httpError(422, "ترم انتخابی معتبر نیست.");
    if (rows[0].is_closed) throw httpError(409, "ترم بسته‌شده قابل تغییر نیست.");
    return rows[0];
  }

  app.post(
    "/api/courses/bulk-term",
    authorize("admin"),
    validate(bulkTermSchema),
    asyncRoute(async (req, res) => {
      const { action, termId, sourceTermId, courseIds = [] } = req.body;
      const result = await withTransaction(async (client) => {
        const target = await assertOpenTerm(client, req.user.org, termId);
        const skipped = [];
        const updated = [];
        const created = [];

        if (action === "assign") {
          for (const courseId of courseIds) {
            const { rows: courseRows } = await client.query(
              `SELECT c.id, c.code, c.title, c.term_id FROM courses c
                WHERE c.organization_id = $1 AND c.id = $2`,
              [req.user.org, courseId],
            );
            const course = courseRows[0];
            if (!course) {
              skipped.push({ courseId, code: "", title: "", reason: "درس پیدا نشد." });
              continue;
            }
            if (String(course.term_id || "") === String(termId)) {
              skipped.push({
                courseId,
                code: course.code,
                title: course.title,
                reason: "این درس هم‌اکنون در ترم مقصد است.",
              });
              continue;
            }
            const { rows: sheetRows } = await client.query(
              `SELECT id, status FROM grade_sheets
                WHERE organization_id = $1 AND course_id = $2`,
              [req.user.org, courseId],
            );
            const sheet = sheetRows[0];
            if (sheet && !["draft", "rejected"].includes(sheet.status)) {
              skipped.push({
                courseId,
                code: course.code,
                title: course.title,
                reason: "برگهٔ نمرهٔ ارسال‌شده دارد.",
              });
              continue;
            }
            const { rows: used } = await client.query(
              `SELECT 1 FROM student_grades sg
                 JOIN grade_items gi ON gi.id = sg.grade_item_id
                WHERE gi.course_id = $1 LIMIT 1`,
              [courseId],
            );
            if (used[0]) {
              skipped.push({
                courseId,
                code: course.code,
                title: course.title,
                reason: "نمره ثبت شده دارد.",
              });
              continue;
            }
            const { rows: dup } = await client.query(
              `SELECT code, title FROM courses
                WHERE organization_id = $1 AND id <> $2 AND term_id = $3
                  AND (lower(code) = lower($4) OR lower(title) = lower($5))`,
              [req.user.org, courseId, termId, course.code, course.title],
            );
            if (dup[0]) {
              skipped.push({
                courseId,
                code: course.code,
                title: course.title,
                reason: "در ترم مقصد درسی با همین کد یا عنوان وجود دارد.",
              });
              continue;
            }
            await client.query(
              `UPDATE courses SET term_id = $1, updated_at = now()
                WHERE id = $2 AND organization_id = $3`,
              [termId, courseId, req.user.org],
            );
            if (sheet)
              await client.query(
                `UPDATE grade_sheets SET term_id = $1, updated_at = now() WHERE id = $2`,
                [termId, sheet.id],
              );
            updated.push({ courseId, code: course.code, title: course.title });
          }
        } else {
          if (sourceTermId === termId)
            throw httpError(422, "ترم مبدأ و مقصد نمی‌توانند یکی باشند.");
          // The source term may already be closed (that is exactly when a term
          // gets copied), so only the target term has to be open.
          const { rows: sourceTermRows } = await client.query(
            `SELECT 1 FROM academic_terms WHERE id = $1 AND organization_id = $2`,
            [sourceTermId, req.user.org],
          );
          if (!sourceTermRows[0]) throw httpError(422, "ترم مبدأ معتبر نیست.");
          const { rows: sourceCourses } = await client.query(
            `SELECT * FROM courses WHERE organization_id = $1 AND term_id = $2
              ORDER BY title`,
            [req.user.org, sourceTermId],
          );
          for (const course of sourceCourses) {
            const { rows: dup } = await client.query(
              `SELECT 1 FROM courses
                WHERE organization_id = $1 AND term_id = $2
                  AND (lower(code) = lower($3) OR lower(title) = lower($4))
                LIMIT 1`,
              [req.user.org, termId, course.code, course.title],
            );
            if (dup[0]) {
              skipped.push({
                courseId: course.id,
                code: course.code,
                title: course.title,
                reason: "در ترم مقصد درسی با همین کد یا عنوان وجود دارد.",
              });
              continue;
            }
            const { rows: inserted } = await client.query(
              `INSERT INTO courses
                 (organization_id, code, title, teacher_name, teacher_user_id, room,
                  weekday, start_time, end_time, term_id, credits, passing_score, level)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
               RETURNING id, code, title`,
              [
                req.user.org,
                course.code,
                course.title,
                course.teacher_name,
                course.teacher_user_id,
                course.room,
                course.weekday,
                course.start_time,
                course.end_time,
                termId,
                course.credits,
                course.passing_score,
                course.level,
              ],
            );
            const newCourse = inserted[0];
            await client.query(
              `INSERT INTO course_students (course_id, student_id)
               SELECT $1, student_id FROM course_students WHERE course_id = $2`,
              [newCourse.id, course.id],
            );
            // Recreate the component structure (never the scores), so the new
            // term starts with the same weights but a clean sheet.
            await client.query(
              `INSERT INTO grade_items
                 (organization_id, course_id, title, kind, weight, max_score,
                  position, source, exam_id, created_by)
               SELECT $1, $2, title, kind, weight, max_score, position, source,
                      NULL, $3
                 FROM grade_items WHERE course_id = $4
               ON CONFLICT (course_id, title) DO NOTHING`,
              [req.user.org, newCourse.id, req.user.sub, course.id],
            );
            created.push({ courseId: newCourse.id, code: newCourse.code, title: newCourse.title });
          }
          if (created.length)
            await audit(client, req.user.org, req.user.sub, "copy", "academic_term", termId, {
              from: sourceTermId,
              created: created.length,
            });
        }

        if (action === "assign" && updated.length)
          await audit(client, req.user.org, req.user.sub, "assign", "academic_term", termId, {
            updated: updated.length,
            skipped: skipped.length,
          });

        return {
          action,
          term: { id: target.id, title: target.title },
          updated,
          created,
          skipped,
        };
      });
      res.json(result);
    }),
  );

  /* ----------------------------- grade items ------------------------------- */

  app.get(
    "/api/grades/sheets/by-course/:courseId",
    authorize("admin", "teacher"),
    asyncRoute(async (req, res) => {
      const course = await loadCourse(req, req.params.courseId);
      const sheet = await withTransaction((client) => ensureSheet(client, course));
      res.json(await loadSheetDetail(sheet, course));
    }),
  );

  app.put(
    "/api/grades/items",
    authorize("admin", "teacher"),
    validate(itemsSchema),
    asyncRoute(async (req, res) => {
      const { courseId, items } = req.body;
      const course = await loadCourse(req, courseId);
      // Check the lock before validating weights so a submitted sheet always
      // reports "locked" rather than a confusing weight error.
      const { rows: existingSheetRows } = await pool.query(
        `SELECT status FROM grade_sheets
          WHERE organization_id = $1 AND course_id = $2
            AND COALESCE(term_id, '00000000-0000-0000-0000-000000000000'::uuid)
                = COALESCE($3::uuid, '00000000-0000-0000-0000-000000000000'::uuid)`,
        [req.user.org, courseId, course.term_id],
      );
      if (
        existingSheetRows[0] &&
        !["draft", "rejected"].includes(existingSheetRows[0].status)
      )
        throw httpError(
          409,
          "پس از ارسال، تغییر مؤلفه‌ها ممکن نیست؛ از مدیر درخواست تغییر کنید.",
        );
      const weightCheck = validateWeights(items);
      if (!weightCheck.ok) throw httpError(422, weightCheck.message);
      const warnings = [];
      await withTransaction(async (client) => {
        const sheet = await ensureSheet(client, course);
        if (!["draft", "rejected"].includes(sheet.status))
          throw httpError(
            409,
            "پس از ارسال، تغییر مؤلفه‌ها ممکن نیست؛ از مدیر درخواست تغییر کنید.",
          );
        const { rows: existing } = await client.query(
          `SELECT id FROM grade_items WHERE course_id = $1`,
          [courseId],
        );
        const existingIds = new Set(existing.map((row) => row.id));
        const keep = new Set();
        for (const item of items) {
          if (item.id) {
            if (!existingIds.has(item.id))
              throw httpError(422, "یکی از مؤلفه‌ها به این درس تعلق ندارد.");
            keep.add(item.id);
          }
        }
        for (const row of existing) {
          if (keep.has(row.id)) continue;
          const { rows: used } = await client.query(
            `SELECT count(*)::int AS count FROM student_grades WHERE grade_item_id = $1`,
            [row.id],
          );
          if (used[0].count > 0)
            warnings.push("مؤلفه‌ای که نمره دارد حذف شد.");
          await client.query(`DELETE FROM grade_items WHERE id = $1`, [row.id]);
        }
        let position = 1;
        for (const item of items) {
          const values = [
            item.title,
            item.kind,
            item.weight,
            item.maxScore,
            position,
            item.source,
            item.examId || null,
          ];
          if (item.id) {
            await client.query(
              `UPDATE grade_items
                  SET title=$1, kind=$2, weight=$3, max_score=$4,
                      position=$5, source=$6, exam_id=$7
                WHERE id=$8 AND course_id=$9`,
              [...values, item.id, courseId],
            );
          } else {
            await client.query(
              `INSERT INTO grade_items
                 (organization_id, course_id, title, kind, weight, max_score,
                  position, source, exam_id, created_by)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
              [
                req.user.org,
                courseId,
                item.title,
                item.kind,
                item.weight,
                item.maxScore,
                position,
                item.source,
                item.examId || null,
                req.user.sub,
              ],
            );
          }
          position += 1;
        }
        await client.query(
          `UPDATE grade_sheets SET updated_at = now() WHERE id = $1`,
          [sheet.id],
        );
        await audit(client, req.user.org, req.user.sub, "update", "grade_items", courseId, {
          count: items.length,
        });
      });
      res.json({ ok: true, warnings });
    }),
  );

  /* ------------------------- attendance component -------------------------- */

  // Attendance is already captured per session; this turns it into a graded
  // component without the teacher re-typing numbers. It can be created or
  // re-synced while the sheet is still editable.
  const attendanceComponentSchema = z.object({
    title: z.string().trim().min(1).max(120).optional(),
    weight: z.coerce.number().positive().max(100),
    maxScore: z.coerce.number().positive().max(1000).default(20),
  });

  app.post(
    "/api/grades/sheets/:sheetId/attendance-component",
    authorize("admin", "teacher"),
    validate(attendanceComponentSchema),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (isTeacher(req) && course.teacher_user_id !== req.user.sub)
        throw httpError(403, "این درس به شما تخصیص نیافته است.");
      if (!["draft", "rejected"].includes(sheet.status))
        throw httpError(
          409,
          "پس از ارسال، تغییر مؤلفهٔ حضور ممکن نیست؛ از مدیر درخواست تغییر کنید.",
        );

      const { rows: sessionRows } = await pool.query(
        `SELECT count(*)::int AS count FROM class_sessions
          WHERE course_id = $1 AND status <> 'cancelled'`,
        [course.id],
      );
      if (!sessionRows[0]?.count)
        throw httpError(422, "برای این درس هیچ جلسه‌ای ثبت نشده است.");

      const { rows: recordRows } = await pool.query(
        `SELECT ar.student_id, ar.status
           FROM attendance_records ar
           JOIN class_sessions s ON s.id = ar.session_id
          WHERE s.course_id = $1 AND s.status <> 'cancelled'
            AND ar.status <> 'unmarked'`,
        [course.id],
      );
      const { rows: studentRows } = await pool.query(
        `SELECT cs.student_id, st.full_name
           FROM course_students cs
           JOIN students st ON st.id = cs.student_id
          WHERE cs.course_id = $1`,
        [course.id],
      );

      const weightByStatus = {
        present: 1,
        late: 1,
        excused: 1,
        left_early: 0.5,
        absent: 0,
      };
      const stats = new Map();
      for (const record of recordRows) {
        const stat = stats.get(record.student_id) || { total: 0, credit: 0 };
        stat.total += 1;
        stat.credit += weightByStatus[record.status] ?? 0;
        stats.set(record.student_id, stat);
      }
      const maxScore = Number(req.body.maxScore);
      const title = req.body.title || "حضور و غیاب";
      const outcomes = studentRows.map((student) => {
        const stat = stats.get(student.student_id) || { total: 0, credit: 0 };
        const percent =
          stat.total > 0 ? Math.round((stat.credit / stat.total) * 10000) / 100 : 0;
        const score = Math.round((percent / 100) * maxScore * 100) / 100;
        return {
          studentId: student.student_id,
          fullName: student.full_name,
          percent,
          score,
        };
      });

      const result = await withTransaction(async (client) => {
        const { rows: existing } = await client.query(
          `SELECT * FROM grade_items
            WHERE course_id = $1 AND source = 'attendance'
            ORDER BY position LIMIT 1`,
          [course.id],
        );
        let itemId;
        if (existing[0]) {
          itemId = existing[0].id;
          await client.query(
            `UPDATE grade_items
                SET title = $1, weight = $2, max_score = $3
              WHERE id = $4`,
            [title, req.body.weight, maxScore, itemId],
          );
        } else {
          const { rows: positionRows } = await client.query(
            `SELECT COALESCE(MAX(position), 0)::int + 1 AS next
               FROM grade_items WHERE course_id = $1`,
            [course.id],
          );
          const { rows: inserted } = await client.query(
            `INSERT INTO grade_items
               (organization_id, course_id, title, kind, weight, max_score,
                position, source, created_by)
             VALUES ($1,$2,$3,'participation',$4,$5,$6,'attendance',$7)
             RETURNING id`,
            [
              req.user.org,
              course.id,
              title,
              req.body.weight,
              maxScore,
              positionRows[0].next,
              req.user.sub,
            ],
          );
          itemId = inserted[0].id;
        }

        const { rows: previousRows } = await client.query(
          `SELECT student_id, score FROM student_grades WHERE grade_item_id = $1`,
          [itemId],
        );
        const previous = new Map(
          previousRows.map((row) => [row.student_id, Number(row.score)]),
        );
        for (const outcome of outcomes) {
          await client.query(
            `INSERT INTO student_grades
               (organization_id, grade_item_id, student_id, score, source,
                confirmed_by_teacher, entered_by, updated_by)
             VALUES ($1,$2,$3,$4,'attendance',true,$5,$5)
             ON CONFLICT (grade_item_id, student_id)
             DO UPDATE SET score = EXCLUDED.score, source = 'attendance',
                           confirmed_by_teacher = true,
                           updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [req.user.org, itemId, outcome.studentId, outcome.score, req.user.sub],
          );
          await recordScoreHistory(client, {
            orgId: req.user.org,
            courseId: course.id,
            itemId,
            itemTitle: title,
            studentId: outcome.studentId,
            studentName: outcome.fullName,
            oldScore: previous.get(outcome.studentId) ?? null,
            newScore: outcome.score,
            action: "attendance",
            userId: req.user.sub,
          });
        }
        await client.query(
          `UPDATE grade_sheets SET updated_at = now() WHERE id = $1`,
          [sheet.id],
        );
        await audit(client, req.user.org, req.user.sub, "sync", "attendance_component", sheet.id, {
          itemId,
          weight: req.body.weight,
          students: outcomes.length,
        });
        return { itemId, created: !existing[0] };
      });

      res.json({
        ok: true,
        itemId: result.itemId,
        created: result.created,
        sessions: sessionRows[0].count,
        synced: outcomes.length,
        attendance: outcomes,
      });
    }),
  );

  /* ------------------------------ grade sheets ----------------------------- */

  app.get(
    "/api/grades/sheets",
    authorize("admin", "teacher"),
    asyncRoute(async (req, res) => {
      const params = [req.user.org];
      let scope = "";
      if (isTeacher(req)) {
        params.push(req.user.sub);
        scope = ` AND c.teacher_user_id = $${params.length}`;
      }
      if (req.query.status) {
        params.push(req.query.status);
        scope += ` AND gs.status = $${params.length}`;
      }
      const { rows } = await pool.query(
        `SELECT gs.id, gs.status, gs.version, gs.submitted_at AS "submittedAt",
                gs.published_at AS "publishedAt", gs.updated_at AS "updatedAt",
                c.id AS "courseId", c.code AS "courseCode", c.title AS "courseTitle",
                c.teacher_name AS "teacherName", t.id AS "termId", t.title AS "termTitle"
           FROM grade_sheets gs
           JOIN courses c ON c.id = gs.course_id
           LEFT JOIN academic_terms t ON t.id = gs.term_id
          WHERE gs.organization_id = $1${scope}
          ORDER BY CASE gs.status
                     WHEN 'submitted' THEN 0
                     WHEN 'rejected' THEN 1
                     WHEN 'approved' THEN 2
                     WHEN 'draft' THEN 3
                     ELSE 4 END,
                   gs.updated_at DESC
          LIMIT 500`,
        params,
      );
      res.json({ sheets: rows });
    }),
  );

  app.get(
    "/api/grades/pending",
    authorize("admin"),
    asyncRoute(async (req, res) => {
      const { rows } = await pool.query(
        `SELECT gs.id, gs.status, gs.version, gs.submitted_at AS "submittedAt",
                gs.change_request AS "changeRequest",
                c.id AS "courseId", c.code AS "courseCode", c.title AS "courseTitle",
                c.teacher_name AS "teacherName", t.title AS "termTitle"
           FROM grade_sheets gs
           JOIN courses c ON c.id = gs.course_id
           LEFT JOIN academic_terms t ON t.id = gs.term_id
          WHERE gs.organization_id = $1 AND gs.status = 'submitted'
          ORDER BY gs.submitted_at ASC
          LIMIT 200`,
        [req.user.org],
      );
      res.json({ sheets: rows });
    }),
  );

  app.get(
    "/api/grades/sheets/:sheetId",
    authorize("admin", "teacher"),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await assertSheetCourseAccess(req, sheet);
      res.json(await loadSheetDetail(sheet, course));
    }),
  );

  app.put(
    "/api/grades/sheets/:sheetId/scores",
    authorize("teacher"),
    validate(scoresSchema),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (course.teacher_user_id !== req.user.sub)
        throw httpError(403, "این درس به شما تخصیص نیافته است.");
      if (!["draft", "rejected"].includes(sheet.status))
        throw httpError(409, "پس از ارسال، نمره فقط با درخواست تغییر مدیر قابل ویرایش است.");

      const { rows: itemRows } = await pool.query(
        `SELECT id, max_score, title FROM grade_items WHERE course_id = $1`,
        [course.id],
      );
      const maxByItem = new Map(itemRows.map((row) => [row.id, Number(row.max_score)]));
      const titleByItem = new Map(itemRows.map((row) => [row.id, row.title]));
      const { rows: studentRows } = await pool.query(
        `SELECT cs.student_id, st.full_name
           FROM course_students cs
           JOIN students st ON st.id = cs.student_id
          WHERE cs.course_id = $1`,
        [course.id],
      );
      const allowedStudents = new Set(studentRows.map((row) => row.student_id));
      const nameByStudent = new Map(
        studentRows.map((row) => [row.student_id, row.full_name]),
      );

      for (const entry of req.body.scores) {
        if (!maxByItem.has(entry.itemId))
          throw httpError(422, "یکی از مؤلفه‌ها به این درس تعلق ندارد.");
        if (!allowedStudents.has(entry.studentId))
          throw httpError(422, "یکی از دانشجویان عضو این درس نیست.");
        if (entry.score > maxByItem.get(entry.itemId) + 0.001)
          throw httpError(422, "نمرهٔ واردشده از حداکثر مجاز بیشتر است.");
      }

      await withTransaction(async (client) => {
        const { rows: previousRows } = await client.query(
          `SELECT sg.student_id, sg.grade_item_id, sg.score
             FROM student_grades sg
             JOIN grade_items gi ON gi.id = sg.grade_item_id
            WHERE gi.course_id = $1`,
          [course.id],
        );
        const previous = new Map(
          previousRows.map((row) => [
            `${row.grade_item_id}:${row.student_id}`,
            Number(row.score),
          ]),
        );
        for (const entry of req.body.scores) {
          await client.query(
            `INSERT INTO student_grades
               (organization_id, grade_item_id, student_id, score, source,
                confirmed_by_teacher, entered_by, updated_by)
             VALUES ($1,$2,$3,$4,'manual',true,$5,$5)
             ON CONFLICT (grade_item_id, student_id)
             DO UPDATE SET score = EXCLUDED.score, source = 'manual',
                           confirmed_by_teacher = true,
                           updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [req.user.org, entry.itemId, entry.studentId, entry.score, req.user.sub],
          );
          await recordScoreHistory(client, {
            orgId: req.user.org,
            courseId: course.id,
            itemId: entry.itemId,
            itemTitle: titleByItem.get(entry.itemId),
            studentId: entry.studentId,
            studentName: nameByStudent.get(entry.studentId),
            oldScore: previous.get(`${entry.itemId}:${entry.studentId}`) ?? null,
            newScore: entry.score,
            action: "save",
            userId: req.user.sub,
          });
        }
        await client.query(
          `UPDATE grade_sheets SET updated_at = now() WHERE id = $1`,
          [sheet.id],
        );
        await audit(client, req.user.org, req.user.sub, "update", "grade_scores", sheet.id, {
          count: req.body.scores.length,
        });
      });
      res.json({ ok: true, saved: req.body.scores.length });
    }),
  );

  // A manually entered score can be wrong; until the sheet is submitted the
  // teacher may clear it (instead of overwriting it with a fake value).
  app.delete(
    "/api/grades/sheets/:sheetId/scores/:studentId/:itemId",
    authorize("teacher", "admin"),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (!["draft", "rejected"].includes(sheet.status))
        throw httpError(
          409,
          "پس از ارسال، حذف نمره ممکن نیست؛ از مدیر درخواست تغییر کنید.",
        );
      const { rows: itemRows } = await pool.query(
        `SELECT id, title FROM grade_items WHERE id = $1 AND course_id = $2`,
        [req.params.itemId, course.id],
      );
      if (!itemRows[0]) throw httpError(404, "مؤلفهٔ نمره پیدا نشد.");

      const cleared = await withTransaction(async (client) => {
        const { rows: previous } = await client.query(
          `SELECT sg.score, st.full_name
             FROM student_grades sg
             LEFT JOIN students st ON st.id = sg.student_id
            WHERE sg.grade_item_id = $1 AND sg.student_id = $2`,
          [req.params.itemId, req.params.studentId],
        );
        if (!previous[0]) return false;
        await client.query(
          `DELETE FROM student_grades WHERE grade_item_id = $1 AND student_id = $2`,
          [req.params.itemId, req.params.studentId],
        );
        await recordScoreHistory(client, {
          orgId: req.user.org,
          courseId: course.id,
          itemId: req.params.itemId,
          itemTitle: itemRows[0].title,
          studentId: req.params.studentId,
          studentName: previous[0].full_name,
          oldScore: previous[0].score,
          newScore: null,
          action: "clear",
          userId: req.user.sub,
        });
        await client.query(
          `UPDATE grade_sheets SET updated_at = now() WHERE id = $1`,
          [sheet.id],
        );
        await audit(client, req.user.org, req.user.sub, "clear", "grade_score", sheet.id, {
          studentId: req.params.studentId,
          itemId: req.params.itemId,
        });
        return true;
      });
      if (!cleared) throw httpError(404, "نمره‌ای برای حذف پیدا نشد.");
      res.json({ ok: true });
    }),
  );

  // Who changed what, from which value to which value, and when.
  app.get(
    "/api/grades/sheets/:sheetId/history",
    authorize("admin", "teacher"),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      const { rows } = await pool.query(
        `SELECT h.id, h.old_score AS "oldScore", h.new_score AS "newScore",
                h.action, h.item_title AS "itemTitle",
                h.student_name AS "studentName", h.student_id AS "studentId",
                h.created_at AS "createdAt", u.display_name AS "changedByName"
           FROM grade_score_history h
           LEFT JOIN users u ON u.id = h.changed_by
          WHERE h.course_id = $1
          ORDER BY h.created_at DESC
          LIMIT 200`,
        [course.id],
      );
      res.json({ history: rows });
    }),
  );

  app.post(
    "/api/grades/sheets/:sheetId/acknowledge-change",
    authorize("teacher"),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (!sheet.change_request)
        throw httpError(409, "درخواست تغییری برای این برگه ثبت نشده است.");
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE grade_sheets
              SET teacher_change_ack_by = $1, teacher_change_ack_at = now(),
                  updated_at = now()
            WHERE id = $2`,
          [req.user.sub, sheet.id],
        );
        await audit(client, req.user.org, req.user.sub, "acknowledge", "grade_sheet", sheet.id, {
          course: course.title,
        });
      });
      res.json({ ok: true });
    }),
  );

  app.post(
    "/api/grades/sheets/:sheetId/submit",
    authorize("teacher"),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (!["draft", "rejected"].includes(sheet.status))
        throw httpError(409, "این برگه در وضعیت قابل ارسال نیست.");
      if (sheet.change_request && !sheet.teacher_change_ack_at)
        throw httpError(409, "ابتدا توضیح مدیر دربارهٔ تغییر را مطالعه و تأیید کنید.");
      const detail = await loadSheetDetail(sheet, course);
      const weightCheck = validateWeights(detail.items);
      if (!weightCheck.ok) throw httpError(422, weightCheck.message);
      if (!detail.students.length)
        throw httpError(422, "هیچ دانشجویی در این درس ثبت نشده است.");
      const missing = [];
      for (const student of detail.students) {
        for (const item of detail.items) {
          const score = detail.scores.find(
            (row) => row.studentId === student.id && row.itemId === item.id,
          );
          if (!score) {
            missing.push(`${student.fullName} / ${item.title}`);
          } else if (!score.confirmed) {
            missing.push(`${student.fullName} / ${item.title} (نیازمند تأیید)`);
          }
        }
      }
      if (missing.length)
        throw httpError(
          422,
          `همهٔ نمرات باید ثبت و تأیید شوند. ${missing.length} مورد باقی مانده است: ` +
            missing.slice(0, 5).join("، ") +
            (missing.length > 5 ? " …" : ""),
        );
      await withTransaction(async (client) => {
        const { rowCount } = await client.query(
          `UPDATE grade_sheets
              SET status = 'submitted', submitted_at = now(),
                  rejection_reason = NULL, reviewed_by = NULL, reviewed_at = NULL,
                  updated_at = now()
            WHERE id = $1 AND status IN ('draft', 'rejected')`,
          [sheet.id],
        );
        if (!rowCount)
          throw httpError(409, "وضعیت برگه هم‌زمان تغییر کرده است؛ صفحه را بازخوانی کنید.");
        await audit(client, req.user.org, req.user.sub, "submit", "grade_sheet", sheet.id, {
          course: course.title,
        });
        const admins = await adminUserIds(req.user.org);
        await notifyUsers(req.user.org, admins, {
          type: "grade",
          title: "برگهٔ نمره برای تأیید ارسال شد",
          message: `${course.title} توسط ${course.teacher_name} ارسال شد.`,
          link: "grade-approvals",
        });
      });
      res.json({ ok: true });
    }),
  );

  app.post(
    "/api/grades/sheets/:sheetId/approve",
    authorize("admin"),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (sheet.status !== "submitted")
        throw httpError(409, "فقط برگهٔ ارسال‌شده قابل تأیید است.");
      await withTransaction(async (client) => {
        const { rowCount } = await client.query(
          `UPDATE grade_sheets
              SET status = 'approved', reviewed_by = $1, reviewed_at = now(),
                  updated_at = now()
            WHERE id = $2 AND status = 'submitted'`,
          [req.user.sub, sheet.id],
        );
        if (!rowCount)
          throw httpError(409, "وضعیت برگه هم‌زمان تغییر کرده است؛ صفحه را بازخوانی کنید.");
        await audit(client, req.user.org, req.user.sub, "approve", "grade_sheet", sheet.id, {
          course: course.title,
        });
        await notifyUsers(
          req.user.org,
          course.teacher_user_id ? [course.teacher_user_id] : [],
          {
            type: "grade",
            title: "برگهٔ نمره تأیید شد",
            message: `${course.title} تأیید شد و آمادهٔ انتشار است.`,
            link: "gradebook",
          },
        );
      });
      res.json({ ok: true });
    }),
  );

  app.post(
    "/api/grades/sheets/:sheetId/reject",
    authorize("admin"),
    validate(reasonSchema),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (!["submitted", "approved"].includes(sheet.status))
        throw httpError(409, "این برگه در وضعیت قابل رد کردن نیست.");
      await withTransaction(async (client) => {
        const { rowCount } = await client.query(
          `UPDATE grade_sheets
              SET status = 'rejected', reviewed_by = $1, reviewed_at = now(),
                  rejection_reason = $2, change_request = NULL,
                  change_requested_by = NULL, change_requested_at = NULL,
                  updated_at = now()
            WHERE id = $3 AND status IN ('submitted', 'approved')`,
          [req.user.sub, req.body.reason, sheet.id],
        );
        if (!rowCount)
          throw httpError(409, "وضعیت برگه هم‌زمان تغییر کرده است؛ صفحه را بازخوانی کنید.");
        await audit(client, req.user.org, req.user.sub, "reject", "grade_sheet", sheet.id, {
          course: course.title,
          reason: req.body.reason,
        });
        await notifyUsers(
          req.user.org,
          course.teacher_user_id ? [course.teacher_user_id] : [],
          {
            type: "grade",
            title: "برگهٔ نمره رد شد",
            message: `${course.title}: ${req.body.reason}`,
            link: "gradebook",
          },
        );
      });
      res.json({ ok: true });
    }),
  );

  app.post(
    "/api/grades/sheets/:sheetId/request-change",
    authorize("admin"),
    validate(reasonSchema),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (!["submitted", "approved"].includes(sheet.status))
        throw httpError(409, "در این وضعیت امکان درخواست تغییر نیست.");
      await withTransaction(async (client) => {
        const { rowCount } = await client.query(
          `UPDATE grade_sheets
              SET status = 'rejected', change_request = $1,
                  change_requested_by = $2, change_requested_at = now(),
                  teacher_change_ack_by = NULL, teacher_change_ack_at = NULL,
                  reviewed_by = $2, reviewed_at = now(), updated_at = now()
            WHERE id = $3 AND status IN ('submitted', 'approved')`,
          [req.body.reason, req.user.sub, sheet.id],
        );
        if (!rowCount)
          throw httpError(409, "وضعیت برگه هم‌زمان تغییر کرده است؛ صفحه را بازخوانی کنید.");
        await audit(client, req.user.org, req.user.sub, "request_change", "grade_sheet", sheet.id, {
          course: course.title,
          reason: req.body.reason,
        });
        await notifyUsers(
          req.user.org,
          course.teacher_user_id ? [course.teacher_user_id] : [],
          {
            type: "grade",
            title: "مدیر درخواست تغییر نمره دارد",
            message: `${course.title}: ${req.body.reason}`,
            link: "gradebook",
          },
        );
      });
      res.json({ ok: true });
    }),
  );

  app.post(
    "/api/grades/sheets/:sheetId/publish",
    authorize("admin"),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (sheet.status !== "approved")
        throw httpError(409, "فقط برگهٔ تأییدشده قابل انتشار است.");
      const detail = await loadSheetDetail(sheet, course);
      const publishedAt = new Date().toISOString();
      const snapshot = {
        version: Number(sheet.version) + 1,
        organizationId: req.user.org,
        publishedAt,
        course: {
          id: course.id,
          code: course.code,
          title: course.title,
          credits: Number(course.credits),
          passingScore: Number(course.passing_score),
          teacherName: course.teacher_name,
        },
        term: course.term_id
          ? { id: course.term_id, code: course.term_code, title: course.term_title }
          : null,
        items: detail.items.map((item) => ({
          id: item.id,
          title: item.title,
          kind: item.kind,
          weight: item.weight,
          maxScore: item.maxScore,
        })),
        students: detail.students.map((student) => {
          const computed = detail.computed.find((row) => row.studentId === student.id);
          return {
            studentId: student.id,
            studentNumber: student.studentNumber,
            fullName: student.fullName,
            scores: detail.items.map((item) => ({
              itemId: item.id,
              title: item.title,
              score:
                detail.scores.find(
                  (row) => row.studentId === student.id && row.itemId === item.id,
                )?.score ?? null,
            })),
            average: computed?.average ?? null,
            passed:
              computed?.average == null
                ? null
                : computed.average >= Number(course.passing_score),
          };
        }),
      };
      const signature = signPayload(snapshot, signingKey);
      const verificationCode = makeVerificationCode(signature);
      await withTransaction(async (client) => {
        const { rowCount } = await client.query(
          `UPDATE grade_sheets
              SET status = 'published', published_at = now(),
                  version = version + 1, snapshot = $1, signature = $2,
                  verification_code = $3, updated_at = now()
            WHERE id = $4 AND status = 'approved'`,
          [snapshot, signature, verificationCode, sheet.id],
        );
        if (!rowCount)
          throw httpError(409, "وضعیت برگه هم‌زمان تغییر کرده است؛ صفحه را بازخوانی کنید.");
        await audit(client, req.user.org, req.user.sub, "publish", "grade_sheet", sheet.id, {
          course: course.title,
          version: snapshot.version,
        });
        for (const student of detail.students) {
          const users = await studentUserIds(req.user.org, student.id);
          await notifyUsers(req.user.org, users, {
            type: "grade",
            title: "کارنامهٔ شما منتشر شد",
            message: `نمرات درس ${course.title} منتشر شد و در بخش کارنامه قابل مشاهده است.`,
            link: "portal",
          });
        }
      });
      res.json({ ok: true, verificationCode, version: snapshot.version });
    }),
  );

  /* ---------------------------- exam integration --------------------------- */

  app.post(
    "/api/grades/sheets/:sheetId/import-exam",
    authorize("teacher"),
    validate(examImportSchema),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (!["draft", "rejected"].includes(sheet.status))
        throw httpError(409, "در این وضعیت امکان وارد کردن نمرهٔ آزمون نیست.");
      const { rows: itemRows } = await pool.query(
        `SELECT id, max_score, title FROM grade_items WHERE id = $1 AND course_id = $2`,
        [req.body.itemId, course.id],
      );
      if (!itemRows[0]) throw httpError(422, "مؤلفهٔ انتخابی به این درس تعلق ندارد.");
      const { rows: examRows } = await pool.query(
        `SELECT id, title FROM exams WHERE id = $1 AND course_id = $2`,
        [req.body.examId, course.id],
      );
      if (!examRows[0]) throw httpError(422, "آزمون انتخابی به این درس تعلق ندارد.");

      const { rows: attempts } = await pool.query(
        `SELECT ea.student_id, ea.score_out_of_20, st.full_name
           FROM exam_attempts ea
           LEFT JOIN students st ON st.id = ea.student_id
          WHERE ea.exam_id = $1
            AND ea.status IN ('submitted','expired')
            AND ea.score_out_of_20 IS NOT NULL`,
        [req.body.examId],
      );
      const maxScore = Number(itemRows[0].max_score);
      let imported = 0;
      await withTransaction(async (client) => {
        const { rows: previousRows } = await client.query(
          `SELECT student_id, score FROM student_grades WHERE grade_item_id = $1`,
          [req.body.itemId],
        );
        const previous = new Map(
          previousRows.map((row) => [row.student_id, Number(row.score)]),
        );
        for (const attempt of attempts) {
          const scaled =
            maxScore === 20
              ? Number(attempt.score_out_of_20)
              : (Number(attempt.score_out_of_20) / 20) * maxScore;
          await client.query(
            `INSERT INTO student_grades
               (organization_id, grade_item_id, student_id, score, source,
                confirmed_by_teacher, entered_by, updated_by)
             VALUES ($1,$2,$3,$4,'exam',false,$5,$5)
             ON CONFLICT (grade_item_id, student_id)
             DO UPDATE SET score = EXCLUDED.score, source = 'exam',
                           confirmed_by_teacher = false,
                           updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [req.user.org, req.body.itemId, attempt.student_id, scaled, req.user.sub],
          );
          await recordScoreHistory(client, {
            orgId: req.user.org,
            courseId: course.id,
            itemId: req.body.itemId,
            itemTitle: itemRows[0].title,
            studentId: attempt.student_id,
            studentName: attempt.full_name,
            oldScore: previous.get(attempt.student_id) ?? null,
            newScore: scaled,
            action: "import",
            userId: req.user.sub,
          });
          imported += 1;
        }
        await client.query(
          `UPDATE grade_sheets SET updated_at = now() WHERE id = $1`,
          [sheet.id],
        );
        await audit(client, req.user.org, req.user.sub, "import_exam", "grade_sheet", sheet.id, {
          examId: req.body.examId,
          imported,
        });
      });
      res.json({ ok: true, imported });
    }),
  );

  app.post(
    "/api/grades/sheets/:sheetId/confirm-exam",
    authorize("teacher"),
    validate(z.object({ itemId: id })),
    asyncRoute(async (req, res) => {
      const sheet = await loadSheetRow(pool, req.params.sheetId, req.user.org);
      const course = await loadCourse(req, sheet.course_id);
      if (!["draft", "rejected"].includes(sheet.status))
        throw httpError(409, "در این وضعیت امکان تأیید نمرات آزمون نیست.");
      const { rowCount } = await pool.query(
        `UPDATE student_grades sg
            SET confirmed_by_teacher = true, updated_by = $1, updated_at = now()
           FROM grade_items gi
          WHERE gi.id = sg.grade_item_id AND gi.course_id = $2
            AND sg.grade_item_id = $3 AND sg.source = 'exam'`,
        [req.user.sub, course.id, req.body.itemId],
      );
      await audit(pool, req.user.org, req.user.sub, "confirm_exam", "grade_sheet", sheet.id, {
        itemId: req.body.itemId,
        confirmed: rowCount,
      });
      res.json({ ok: true, confirmed: rowCount });
    }),
  );

  /* ------------------------------ analytics -------------------------------- */

  app.get(
    "/api/grades/analytics",
    authorize("admin", "teacher"),
    asyncRoute(async (req, res) => {
      const params = [req.user.org];
      let scope = "";
      if (isTeacher(req)) {
        params.push(req.user.sub);
        scope = ` AND c.teacher_user_id = $${params.length}`;
      }
      if (req.query.termId) {
        params.push(req.query.termId);
        scope += ` AND gs.term_id = $${params.length}`;
      }
      if (req.query.courseId) {
        params.push(req.query.courseId);
        scope += ` AND c.id = $${params.length}`;
      }
      const { rows: sheets } = await pool.query(
        `SELECT gs.*, c.title AS course_title, c.code AS course_code,
                c.credits, c.passing_score, c.teacher_name
           FROM grade_sheets gs
           JOIN courses c ON c.id = gs.course_id
          WHERE gs.organization_id = $1${scope}
          ORDER BY gs.updated_at DESC`,
        params,
      );
      const published = sheets.filter((sheet) => sheet.status === "published");
      const courseStats = [];
      const allAverages = [];
      const studentMap = new Map();
      for (const sheet of published) {
        const snapshot = sheet.snapshot || {};
        const rows = Array.isArray(snapshot.students) ? snapshot.students : [];
        const averages = rows
          .map((row) => row.average)
          .filter((value) => value !== null && value !== undefined)
          .map(Number);
        allAverages.push(...averages);
        for (const row of rows) {
          if (row.average === null || row.average === undefined) continue;
          const current = studentMap.get(row.studentId) || {
            studentId: row.studentId,
            fullName: row.fullName,
            studentNumber: row.studentNumber,
            entries: [],
          };
          current.entries.push({
            courseId: sheet.course_id,
            courseTitle: sheet.course_title,
            average: Number(row.average),
            credits: Number(sheet.credits),
            passingScore: Number(sheet.passing_score),
          });
          studentMap.set(row.studentId, current);
        }
        courseStats.push({
          sheetId: sheet.id,
          courseId: sheet.course_id,
          courseCode: sheet.course_code,
          title: sheet.course_title,
          teacherName: sheet.teacher_name,
          average: mean(averages),
          median: median(averages),
          stdDev: stdDev(averages),
          passRate: passRate(averages, Number(sheet.passing_score)),
          count: averages.length,
          histogram: histogram(averages),
          publishedAt: sheet.published_at,
        });
      }
      const students = [...studentMap.values()].map((student) => {
        const gpa = computeGpa(student.entries);
        const scores = student.entries.map((entry) => entry.average);
        const risk = riskIndex({
          gpa: gpa.gpa,
          attendancePercent: null,
          trend: trendSlope(scores),
          missingRatio: 0,
        });
        return {
          studentId: student.studentId,
          fullName: student.fullName,
          studentNumber: student.studentNumber,
          gpa: gpa.gpa,
          totalCredits: gpa.totalCredits,
          passedCredits: gpa.passedCredits,
          courses: gpa.courses,
          risk,
          percentile: percentileRank(gpa.gpa, [...studentMap.values()].map((other) =>
            computeGpa(other.entries).gpa,
          )),
          recommendations: recommendations({ gpa: gpa.gpa, attendancePercent: null, trend: trendSlope(scores), missingRatio: 0 }),
        };
      });

      const risks = { low: 0, medium: 0, high: 0, critical: 0 };
      for (const student of students) risks[student.risk.level] += 1;

      const itemStats = [];
      for (const sheet of published) {
        const snapshot = sheet.snapshot || {};
        for (const item of snapshot.items || []) {
          const values = (snapshot.students || [])
            .map((student) =>
              student.scores?.find((score) => score.itemId === item.id)?.score,
            )
            .filter((value) => value !== null && value !== undefined)
            .map(Number);
          const analysis = itemAnalysis(values, item.maxScore);
          itemStats.push({
            sheetId: sheet.id,
            courseTitle: sheet.course_title,
            itemTitle: item.title,
            kind: item.kind,
            weight: item.weight,
            average: mean(values),
            ...analysis,
          });
        }
      }

      res.json({
        kpis: {
          publishedSheets: published.length,
          pendingSheets: sheets.filter((sheet) => sheet.status === "submitted").length,
          draftSheets: sheets.filter((sheet) => ["draft", "rejected"].includes(sheet.status)).length,
          students: students.length,
          overallAverage: mean(allAverages),
          overallPassRate: passRate(allAverages),
        },
        courses: courseStats,
        students,
        risks,
        itemStats,
      });
    }),
  );

  /* ------------------------------ transcripts ------------------------------ */

  async function buildStudentTranscript(orgId, studentId, termId) {
    const { rows: studentRows } = await pool.query(
      `SELECT id, student_number, full_name, major, term
         FROM students WHERE id = $1 AND organization_id = $2`,
      [studentId, orgId],
    );
    const student = studentRows[0];
    if (!student) throw httpError(404, "دانشجو پیدا نشد.");
    const { rows: orgRows } = await pool.query(
      `SELECT name FROM organizations WHERE id = $1`,
      [orgId],
    );
    const { rows: termRows } = await pool.query(
      `SELECT id, code, title, level FROM academic_terms
        WHERE id = $1 AND organization_id = $2`,
      [termId, orgId],
    );
    const term = termRows[0];
    if (!term) throw httpError(404, "ترم پیدا نشد.");

    // Snapshots are the single source of truth. The live course/roster tables
    // may have changed since publication and must never rewrite a transcript
    // that was already signed and possibly printed.
    const { rows: sheets } = await pool.query(
      `SELECT gs.id, gs.course_id, gs.snapshot, gs.verification_code,
              gs.published_at
         FROM grade_sheets gs
        WHERE gs.organization_id = $1 AND gs.term_id = $2
          AND gs.status = 'published'
          AND gs.snapshot IS NOT NULL
          AND EXISTS (
            SELECT 1
              FROM jsonb_array_elements(
                     COALESCE(gs.snapshot->'students', '[]'::jsonb)
                   ) AS entry
             WHERE entry->>'studentId' = $3::text
          )
        ORDER BY gs.snapshot->'course'->>'title'`,
      [orgId, termId, studentId],
    );
    if (!sheets.length)
      throw httpError(404, "کارنامه‌ای برای این ترم منتشر نشده است.");

    let publishedStudent = null;
    const courses = sheets.map((sheet) => {
      const snapshot = sheet.snapshot || {};
      const course = snapshot.course || {};
      const entry = (snapshot.students || []).find(
        (row) => String(row.studentId) === String(studentId),
      );
      if (!publishedStudent && entry) publishedStudent = entry;
      return {
        sheetId: sheet.id,
        courseId: course.id || sheet.course_id,
        code: course.code || "",
        title: course.title || "",
        credits: Number(course.credits ?? 0),
        passingScore: Number(course.passingScore ?? 10),
        teacherName: course.teacherName || "",
        items: (snapshot.items || []).map((item) => ({
          title: item.title,
          kind: item.kind,
          weight: Number(item.weight),
          maxScore: Number(item.maxScore),
          score: entry?.scores?.find((score) => score.itemId === item.id)?.score ?? null,
        })),
        average: entry?.average ?? null,
        passed: entry?.passed ?? null,
        verificationCode: sheet.verification_code,
      };
    });

    const gpa = computeGpa(courses);
    const payload = {
      schema: "hozorban.transcript.v1",
      organizationId: orgId,
      organization: { id: orgId, name: orgRows[0]?.name || "" },
      student: {
        id: student.id,
        studentNumber: publishedStudent?.studentNumber || student.student_number,
        fullName: publishedStudent?.fullName || student.full_name,
        major: student.major,
      },
      term: { id: term.id, code: term.code, title: term.title, level: term.level },
      courses,
      gpa: gpa.gpa,
      totalCredits: gpa.totalCredits,
      passedCredits: gpa.passedCredits,
    };
    return { payload, student, term, courses, gpa };
  }

  async function ensureTranscript(orgId, studentId, termId, issuedBy) {
    const built = await buildStudentTranscript(orgId, studentId, termId);
    const record = await withTransaction(async (client) => {
      const { rows: activeRows } = await client.query(
        `SELECT * FROM transcripts
          WHERE student_id = $1 AND term_id = $2 AND status = 'active'
          ORDER BY version DESC
          LIMIT 1`,
        [studentId, termId],
      );
      const { rows: maxRows } = await client.query(
        `SELECT COALESCE(MAX(version), 0)::int AS max
           FROM transcripts WHERE student_id = $1 AND term_id = $2`,
        [studentId, termId],
      );
      const active = activeRows[0];
      if (active && canonicalize(active.payload) === canonicalize(built.payload))
        return active;
      // A published sheet changed (or a first transcript is issued): archive the
      // old version instead of overwriting it, then sign a fresh version.
      if (active)
        await client.query(
          `UPDATE transcripts
              SET status = 'superseded', superseded_at = now()
            WHERE id = $1`,
          [active.id],
        );
      const nextVersion = Number(maxRows[0]?.max || 0) + 1;
      const signature = signPayload(built.payload, signingKey);
      // Salt the code with the version so re-issuing a payload that matches an
      // older archived version still gets a distinct verification code.
      const verificationCode = makeVerificationCode(
        `${signature}:v${nextVersion}`,
      );
      const { rows } = await client.query(
        `INSERT INTO transcripts
           (organization_id, student_id, term_id, version, status, payload,
            signature, verification_code, issued_by, reissue_reason)
         VALUES ($1,$2,$3,$4,'active',$5,$6,$7,$8,$9)
         RETURNING *`,
        [
          orgId,
          studentId,
          termId,
          nextVersion,
          built.payload,
          signature,
          verificationCode,
          issuedBy || null,
          active ? "بازصدور خودکار پس از انتشار برگهٔ جدید" : null,
        ],
      );
      return rows[0];
    });
    return { ...built, record };
  }

  function transcriptResponse(record, built) {
    return {
      verificationCode: record.verification_code,
      signature: record.signature,
      issuedAt: record.issued_at,
      issuedBy: record.issued_by,
      version: record.version,
      status: record.status,
      payload: built.payload,
      student: built.student,
      term: built.term,
      courses: built.courses,
      gpa: built.payload.gpa,
    };
  }

  app.get(
    "/api/transcripts/mine",
    authorize("student"),
    asyncRoute(async (req, res) => {
      const student = await findStudentByUserId(req.user.sub, req.user.org);
      if (!student) return res.json({ terms: [] });
      const { rows } = await pool.query(
        `SELECT DISTINCT t.id, t.code, t.title, t.level,
                (SELECT count(*)::int FROM transcripts tr
                  WHERE tr.student_id = $2 AND tr.term_id = t.id
                    AND tr.status = 'active') AS issued
           FROM academic_terms t
           JOIN grade_sheets gs
             ON gs.term_id = t.id
            AND gs.organization_id = t.organization_id
            AND gs.status = 'published'
          WHERE t.organization_id = $1
            AND EXISTS (
              SELECT 1
                FROM jsonb_array_elements(
                       COALESCE(gs.snapshot->'students', '[]'::jsonb)
                     ) AS entry
               WHERE entry->>'studentId' = $2::text
            )
          ORDER BY t.code DESC`,
        [req.user.org, student.id],
      );
      res.json({ terms: rows });
    }),
  );

  app.get(
    "/api/transcripts/mine/:termId",
    authorize("student"),
    asyncRoute(async (req, res) => {
      const student = await findStudentByUserId(req.user.sub, req.user.org);
      if (!student) throw httpError(404, "حساب دانشجویی شما پیدا نشد.");
      const { record, ...built } = await ensureTranscript(
        req.user.org,
        student.id,
        req.params.termId,
        req.user.sub,
      );
      res.json(transcriptResponse(record, built));
    }),
  );

  app.get(
    "/api/transcripts/student/:studentId",
    authorize("admin"),
    asyncRoute(async (req, res) => {
      const { rows: termRows } = await pool.query(
        `SELECT DISTINCT t.id, t.code, t.title
           FROM academic_terms t
           JOIN grade_sheets gs
             ON gs.term_id = t.id
            AND gs.organization_id = t.organization_id
            AND gs.status = 'published'
          WHERE t.organization_id = $1
            AND EXISTS (
              SELECT 1
                FROM jsonb_array_elements(
                       COALESCE(gs.snapshot->'students', '[]'::jsonb)
                     ) AS entry
               WHERE entry->>'studentId' = $2::text
            )
          ORDER BY t.code DESC`,
        [req.user.org, req.params.studentId],
      );
      if (!termRows.length) return res.json({ terms: [] });
      const termId = req.query.termId || termRows[0].id;
      const { record, ...built } = await ensureTranscript(
        req.user.org,
        req.params.studentId,
        termId,
        req.user.sub,
      );
      res.json({
        terms: termRows,
        transcript: transcriptResponse(record, built),
        publicBaseUrl,
      });
    }),
  );

  /* ------------------------- cumulative transcript ------------------------- */

  // A single, print-ready view of every published term. It is always rebuilt
  // from the immutable sheet snapshots, so it can never drift from the signed
  // per-term transcript that a student already holds.
  app.get(
    "/api/transcripts/student/:studentId/cumulative",
    authorize("admin"),
    asyncRoute(async (req, res) => {
      const studentId = req.params.studentId;
      const { rows: studentRows } = await pool.query(
        `SELECT id, student_number, full_name, major FROM students
          WHERE id = $1 AND organization_id = $2`,
        [studentId, req.user.org],
      );
      const student = studentRows[0];
      if (!student) throw httpError(404, "دانشجو پیدا نشد.");
      const { rows: orgRows } = await pool.query(
        `SELECT name FROM organizations WHERE id = $1`,
        [req.user.org],
      );
      const { rows: sheets } = await pool.query(
        `SELECT gs.id, gs.course_id, gs.snapshot, gs.verification_code,
                gs.published_at, t.id AS term_id, t.code AS term_code,
                t.title AS term_title
           FROM grade_sheets gs
           LEFT JOIN academic_terms t ON t.id = gs.term_id
          WHERE gs.organization_id = $1 AND gs.status = 'published'
            AND gs.snapshot IS NOT NULL
            AND EXISTS (
              SELECT 1
                FROM jsonb_array_elements(
                       COALESCE(gs.snapshot->'students', '[]'::jsonb)
                     ) AS entry
               WHERE entry->>'studentId' = $2::text
            )
          ORDER BY t.code NULLS LAST, gs.snapshot->'course'->>'title'`,
        [req.user.org, studentId],
      );

      const termMap = new Map();
      for (const sheet of sheets) {
        const snapshot = sheet.snapshot || {};
        const snapshotCourse = snapshot.course || {};
        const entry = (snapshot.students || []).find(
          (row) => String(row.studentId) === String(studentId),
        );
        if (!entry) continue;
        const key = sheet.term_id || "no-term";
        const bucket = termMap.get(key) || {
          termId: sheet.term_id,
          termCode: sheet.term_code || "",
          termTitle: sheet.term_title || "بدون ترم",
          courses: [],
        };
        bucket.courses.push({
          sheetId: sheet.id,
          courseId: snapshotCourse.id || sheet.course_id,
          code: snapshotCourse.code || "",
          title: snapshotCourse.title || "",
          credits: Number(snapshotCourse.credits ?? 0),
          passingScore: Number(snapshotCourse.passingScore ?? 10),
          teacherName: snapshotCourse.teacherName || "",
          average: entry.average ?? null,
          passed: entry.passed ?? null,
          verificationCode: sheet.verification_code,
          publishedAt: sheet.published_at,
        });
        termMap.set(key, bucket);
      }

      const terms = [...termMap.values()].map((term) => {
        const gpa = computeGpa(term.courses);
        return {
          ...term,
          courses: gpa.courses.map((course) => ({
            ...course,
            average: course.average,
            passed: course.passed,
            gradePoint: course.gradePoint,
          })),
          gpa: gpa.gpa,
          totalCredits: gpa.totalCredits,
          passedCredits: gpa.passedCredits,
          courseCount: term.courses.length,
        };
      });
      const allCourses = terms.flatMap((term) => term.courses);
      const cumulative = computeGpa(allCourses);
      const responses = {
        student: {
          id: student.id,
          studentNumber: student.student_number,
          fullName: student.full_name,
          major: student.major,
        },
        organization: { id: req.user.org, name: orgRows[0]?.name || "" },
        terms,
        cumulative: {
          gpa: cumulative.gpa,
          totalCredits: cumulative.totalCredits,
          passedCredits: cumulative.passedCredits,
          gradedCourses: cumulative.gradedCourses,
          terms: terms.length,
        },
        generatedAt: new Date().toISOString(),
      };
      res.json(responses);
    }),
  );

  /* --------------------------- student analysis ---------------------------- */

  app.get(
    "/api/transcripts/me/analysis",
    authorize("student"),
    asyncRoute(async (req, res) => {
      const student = await findStudentByUserId(req.user.sub, req.user.org);
      if (!student) return res.json({ available: false, terms: [] });
      const { rows: sheets } = await pool.query(
        `SELECT gs.*, t.code AS term_code, t.title AS term_title,
                t.id AS term_id
           FROM grade_sheets gs
           LEFT JOIN academic_terms t ON t.id = gs.term_id
          WHERE gs.organization_id = $1 AND gs.status = 'published'
            AND gs.snapshot IS NOT NULL
            AND EXISTS (
              SELECT 1
                FROM jsonb_array_elements(
                       COALESCE(gs.snapshot->'students', '[]'::jsonb)
                     ) AS entry
               WHERE entry->>'studentId' = $2::text
            )
          ORDER BY t.code, gs.snapshot->'course'->>'title'`,
        [req.user.org, student.id],
      );
      if (!sheets.length)
        return res.json({ available: false, terms: [], message: "هنوز کارنامه‌ای منتشر نشده است." });

      const byTerm = new Map();
      for (const sheet of sheets) {
        const snapshot = sheet.snapshot || {};
        const entry = (snapshot.students || []).find(
          (row) => String(row.studentId) === String(student.id),
        );
        if (!entry) continue;
        const key = sheet.term_id || "no-term";
        const snapshotCourse = snapshot.course || {};
        const bucket = byTerm.get(key) || {
          termId: sheet.term_id,
          termTitle: sheet.term_title || "بدون ترم",
          termCode: sheet.term_code || "",
          courses: [],
        };
        bucket.courses.push({
          courseId: snapshotCourse.id || sheet.course_id,
          title: snapshotCourse.title || "",
          code: snapshotCourse.code || "",
          credits: Number(snapshotCourse.credits ?? 0),
          passingScore: Number(snapshotCourse.passingScore ?? 10),
          average: entry.average,
          passed: entry.passed,
        });
        byTerm.set(key, bucket);
      }

      const terms = [...byTerm.values()].map((bucket) => {
        const gpa = computeGpa(bucket.courses);
        const averages = bucket.courses
          .map((course) => course.average)
          .filter((value) => value !== null && value !== undefined)
          .map(Number);
        return {
          ...bucket,
          gpa: gpa.gpa,
          totalCredits: gpa.totalCredits,
          passedCredits: gpa.passedCredits,
          average: mean(averages),
          strongest: [...bucket.courses]
            .filter((course) => course.average !== null)
            .sort((a, b) => b.average - a.average)[0] || null,
          weakest: [...bucket.courses]
            .filter((course) => course.average !== null)
            .sort((a, b) => a.average - b.average)[0] || null,
        };
      });

      const ordered = [...terms].reverse();
      const slope = trendSlope(ordered.map((term) => term.gpa).filter((value) => value !== null));
      const allCourses = terms.flatMap((term) => term.courses);
      const cumulative = computeGpa(allCourses);
      const classAverages = allCourses
        .map((course) => course.average)
        .filter((value) => value !== null);
      const risk = riskIndex({
        gpa: cumulative.gpa,
        attendancePercent: null,
        trend: slope,
        missingRatio: 0,
      });
      res.json({
        available: true,
        student: {
          id: student.id,
          fullName: student.fullName,
          studentNumber: student.studentNumber,
        },
        terms,
        cumulative: {
          gpa: cumulative.gpa,
          totalCredits: cumulative.totalCredits,
          passedCredits: cumulative.passedCredits,
          percentile: percentileRank(cumulative.gpa, classAverages),
        },
        trend: { slope, label: trendLabel(slope).label, key: trendLabel(slope).key },
        risk,
        recommendations: recommendations({
          gpa: cumulative.gpa,
          attendancePercent: null,
          trend: slope,
          missingRatio: 0,
          weakestCourse: terms[terms.length - 1]?.weakest || null,
        }),
      });
    }),
  );
}
