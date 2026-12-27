import { createServer } from "http";
import app from "./app.js";
import { logger } from "./lib/logger.js";
import { initSocketIO } from "./socket/index.js";
import { isDatabaseConfigured } from "../shared/db.js";
import { startNotificationWorker } from "./services/notificationQueue.js";

// ── Startup environment validation ────────────────────────────────────────────
// Log warnings for optional or environment-specific variables; only hard-exit
// for truly required values that cannot be recovered from.
const HARD_REQUIRED: Record<string, string> = {
  DATABASE_URL: "PostgreSQL connection string — required for sessions and data",
};

let startupOk = true;
for (const [key, description] of Object.entries(HARD_REQUIRED)) {
  if (!process.env[key]) {
    logger.error({ envVar: key }, `Missing required environment variable: ${key} (${description})`);
    startupOk = false;
  }
}

if (!process.env.GOOGLE_CLIENT_ID && !process.env.OIDC_CLIENT_ID) {
  logger.warn(
    { envVar: "GOOGLE_CLIENT_ID" },
    "Missing Google OAuth client ID (set GOOGLE_CLIENT_ID). Login will be unavailable.",
  );
}

if (!startupOk) {
  logger.fatal("Server cannot start safely — one or more required environment variables are missing. Set them and restart.");
  process.exit(1);
}

if (!process.env.SESSION_SECRET) {
  logger.warn(
    "SESSION_SECRET is not set. Set it to a long random string to protect session cookies.",
  );
}

if (!process.env.GEMINI_API_KEY) {
  logger.warn(
    { envVar: "GEMINI_API_KEY" },
    "GEMINI_API_KEY is not set. POST /api/ocr/scan-grades will use each user's saved Gemini key, or return 503 if none is available.",
  );
}

// ── Verify database connectivity (non-fatal) ──────────────────────────────────
// We attempt a quick connectivity probe and log the result, but we do NOT
// exit on failure.  In autoscale/Cloud Run the managed database may not be
// reachable under the development hostname; the deploy must still promote so
// the runtime can inject the correct production DATABASE_URL on subsequent
// deploys.  Individual routes return 503 when the pool is unavailable.
import { db } from "../shared/db.js";
import { sql } from "drizzle-orm";

async function probeDb(attempt = 1): Promise<void> {
  if (!isDatabaseConfigured) {
    logger.warn("DATABASE_URL is not configured — skipping database health probe. Database-dependent routes will fail until it is set.");
    return;
  }

  const MAX_ATTEMPTS = 5;
  const DELAY_MS = 3000;
  try {
    await db.execute(sql`SELECT 1`);
    
    // Create tables in dependency order: base tables first, then tables that reference them
    // 1. Create users table (no dependencies)
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS users (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar UNIQUE,
        first_name varchar,
        last_name varchar,
        profile_image_url varchar,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_started_at timestamptz`);
    await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at timestamptz`);
    await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS profession varchar(30)`);
    await db.execute(sql`ALTER TABLE grades ADD COLUMN IF NOT EXISTS appreciation text`);
    await db.execute(sql`ALTER TABLE school_members ADD COLUMN IF NOT EXISTS invite_token varchar(64)`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_school_members_invite_token" ON school_members(invite_token)`);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS school_info (
        id varchar(64) PRIMARY KEY,
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        nom varchar(255) NOT NULL DEFAULT '',
        wilaya varchar(100) NOT NULL DEFAULT '',
        commune varchar(100) NOT NULL DEFAULT '',
        stage varchar(10) NOT NULL DEFAULT 'moyen',
        annee varchar(20) NOT NULL DEFAULT '2026-2027',
        directeur varchar(255) DEFAULT '',
        phone varchar(30) DEFAULT '',
        sms_gateway_url varchar(500) DEFAULT '',
        sms_gateway_api_key varchar(500) DEFAULT '',
        join_code varchar(10),
        support_phone varchar(30) DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`ALTER TABLE students ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT ''`);
    await db.execute(sql`ALTER TABLE school_info ADD COLUMN IF NOT EXISTS stage varchar(10) NOT NULL DEFAULT 'moyen'`);
    await db.execute(sql`ALTER TABLE school_info ADD COLUMN IF NOT EXISTS directeur varchar(255) DEFAULT ''`);
    await db.execute(sql`ALTER TABLE school_info ADD COLUMN IF NOT EXISTS phone varchar(30) DEFAULT ''`);
    await db.execute(sql`ALTER TABLE school_info ADD COLUMN IF NOT EXISTS sms_gateway_url varchar(500) DEFAULT ''`);
    await db.execute(sql`ALTER TABLE school_info ADD COLUMN IF NOT EXISTS sms_gateway_api_key varchar(500) DEFAULT ''`);
    await db.execute(sql`ALTER TABLE school_info ADD COLUMN IF NOT EXISTS join_code varchar(10)`);
    await db.execute(sql`ALTER TABLE school_info ADD COLUMN IF NOT EXISTS support_phone varchar(30) DEFAULT ''`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS school_info_join_code_unique ON school_info(join_code)`);
    
    // 2. Create enum types needed by students table
    await db.execute(sql`DO $$ BEGIN CREATE TYPE niveau AS ENUM ('1AM','2AM','3AM','4AM'); EXCEPTION WHEN duplicate_object THEN null; END $$`);
    await db.execute(sql`ALTER TYPE niveau ADD VALUE IF NOT EXISTS '1AS'`);
    await db.execute(sql`ALTER TYPE niveau ADD VALUE IF NOT EXISTS '2AS'`);
    await db.execute(sql`ALTER TYPE niveau ADD VALUE IF NOT EXISTS '3AS'`);
    await db.execute(sql`DO $$ BEGIN CREATE TYPE sexe AS ENUM ('M','F'); EXCEPTION WHEN duplicate_object THEN null; END $$`);
    await db.execute(sql`DO $$ BEGIN CREATE TYPE statut_eleve AS ENUM ('nouveau','redoublant'); EXCEPTION WHEN duplicate_object THEN null; END $$`);
    await db.execute(sql`DO $$ BEGIN CREATE TYPE resultat_eleve AS ENUM ('admis','non_admis'); EXCEPTION WHEN duplicate_object THEN null; END $$`);
    
    // 3. Create students table (references users)
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS students (
        id varchar(64) PRIMARY KEY,
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        nom_prenom varchar(255) NOT NULL,
        date_naissance varchar(30),
        niveau niveau NOT NULL,
        classe varchar(10) NOT NULL,
        filiere varchar(30),
        sexe sexe NOT NULL,
        statut statut_eleve NOT NULL DEFAULT 'nouveau',
        resultat resultat_eleve,
        annee varchar(20) NOT NULL DEFAULT '2026-2027',
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`ALTER TABLE students ADD COLUMN IF NOT EXISTS filiere varchar(30)`);
    await db.execute(sql`ALTER TABLE students ADD COLUMN IF NOT EXISTS internat varchar(20)`);
    await db.execute(sql`ALTER TABLE students ADD COLUMN IF NOT EXISTS raqm integer`);
    await db.execute(sql`ALTER TABLE students ADD COLUMN IF NOT EXISTS parent_phone varchar(30)`);
    await db.execute(sql`ALTER TABLE students ADD COLUMN IF NOT EXISTS qr_token varchar(64)`);
    
    // 4. Create grades table (references users and students)
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS grades (
        id varchar(64) PRIMARY KEY,
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_id varchar(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        annee varchar(20) NOT NULL DEFAULT '2026-2027',
        trimestre integer NOT NULL CHECK (trimestre IN (1,2,3)),
        subject varchar(50) NOT NULL,
        grade_type varchar(20) NOT NULL DEFAULT 'general',
        score numeric(5,2) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`ALTER TABLE grades ADD COLUMN IF NOT EXISTS grade_type varchar(20) NOT NULL DEFAULT 'general'`);
    await db.execute(sql`
      UPDATE grades SET subject = CASE subject
        WHEN 'عربية' THEN 'arabe'
        WHEN 'فرنسية' THEN 'francais'
        WHEN 'رياضيات' THEN 'maths'
        WHEN 'علوم' THEN 'svt'
        WHEN 'تربية إسلامية' THEN 'islam'
        WHEN 'تربية اسلامية' THEN 'islam'
        WHEN 'تاريخ وجغرافيا' THEN 'histoire_geo'
        WHEN 'تربية مدنية' THEN 'civique'
        WHEN 'إنجليزية' THEN 'anglais'
        WHEN 'انجليزية' THEN 'anglais'
        WHEN 'تربية تشكيلية' THEN 'arts'
        WHEN 'تربية موسيقية' THEN 'arts'
        WHEN 'تربية بدنية' THEN 'eps'
        ELSE subject
      END
      WHERE subject IN (
        'عربية','فرنسية','رياضيات','علوم','تربية إسلامية','تربية اسلامية',
        'تاريخ وجغرافيا','تربية مدنية','إنجليزية','انجليزية',
        'تربية تشكيلية','تربية موسيقية','تربية بدنية'
      )
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS absences (
        id varchar(64) PRIMARY KEY,
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_id varchar(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        annee varchar(20) NOT NULL DEFAULT '2026-2027',
        trimestre integer NOT NULL,
        justified_hours integer NOT NULL DEFAULT 0,
        unjustified_hours integer NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    // 5. Create student_daily_attendance table (references users and students)
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS student_daily_attendance (
        id varchar(64) PRIMARY KEY,
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_id varchar(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        attendance_date varchar(10) NOT NULL,
        annee varchar(20) NOT NULL DEFAULT '2026-2027',
        status varchar(100) NOT NULL,
        is_absent boolean NOT NULL,
        parent_absence_reason varchar(500),
        parent_absence_reason_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_student_daily_attendance_user_student_date"
        ON student_daily_attendance(user_id, student_id, attendance_date);
      CREATE INDEX IF NOT EXISTS "IDX_student_daily_attendance_user_date"
        ON student_daily_attendance(user_id, attendance_date)
    `);
    await db.execute(sql`ALTER TABLE student_daily_attendance ADD COLUMN IF NOT EXISTS annee varchar(20) NOT NULL DEFAULT '2026-2027'`);
    await db.execute(sql`ALTER TABLE student_daily_attendance ADD COLUMN IF NOT EXISTS parent_absence_reason varchar(500)`);
    await db.execute(sql`ALTER TABLE student_daily_attendance ADD COLUMN IF NOT EXISTS parent_absence_reason_at timestamptz`);
    await db.execute(sql`
      ALTER TABLE IF EXISTS school_info ALTER COLUMN annee SET DEFAULT '2026-2027';
      ALTER TABLE IF EXISTS students ALTER COLUMN annee SET DEFAULT '2026-2027';
      ALTER TABLE IF EXISTS grades ALTER COLUMN annee SET DEFAULT '2026-2027';
      ALTER TABLE IF EXISTS absences ALTER COLUMN annee SET DEFAULT '2026-2027';
      ALTER TABLE IF EXISTS student_daily_attendance ALTER COLUMN annee SET DEFAULT '2026-2027';
      ALTER TABLE IF EXISTS orientation_wishes ALTER COLUMN annee SET DEFAULT '2026-2027';
      ALTER TABLE IF EXISTS timetable_slots ALTER COLUMN annee SET DEFAULT '2026-2027'
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS assessment_events (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        annee varchar(20) NOT NULL DEFAULT '2026-2027',
        trimestre integer,
        classe varchar(80),
        subject varchar(100) NOT NULL,
        kind varchar(20) NOT NULL DEFAULT 'test',
        title varchar(255) NOT NULL,
        event_date varchar(10) NOT NULL,
        start_time varchar(5),
        end_time varchar(5),
        room varchar(100),
        notes varchar(500),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS "IDX_assessment_events_user_date"
      ON assessment_events(user_id, event_date)
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS timetable_teachers (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name varchar(255) NOT NULL,
        subjects jsonb DEFAULT '[]'::jsonb,
        phone varchar(30),
        color varchar(20) NOT NULL DEFAULT '#3b82f6',
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS timetable_rooms (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name varchar(100) NOT NULL,
        type varchar(30) NOT NULL DEFAULT 'classroom',
        capacity integer,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS timetable_slots (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        annee varchar(20) NOT NULL DEFAULT '2026-2027',
        classe varchar(30) NOT NULL,
        subject varchar(100) NOT NULL,
        alternate_subject varchar(100),
        teacher_id varchar REFERENCES timetable_teachers(id) ON DELETE SET NULL,
        alternate_teacher_id varchar REFERENCES timetable_teachers(id) ON DELETE SET NULL,
        room_id varchar REFERENCES timetable_rooms(id) ON DELETE SET NULL,
        day integer NOT NULL,
        period integer NOT NULL,
        notes varchar(500),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      ALTER TABLE timetable_teachers ADD COLUMN IF NOT EXISTS subjects jsonb DEFAULT '[]'::jsonb;
      ALTER TABLE timetable_teachers ADD COLUMN IF NOT EXISTS phone varchar(30);
      ALTER TABLE timetable_teachers ADD COLUMN IF NOT EXISTS color varchar(20) NOT NULL DEFAULT '#3b82f6';
      ALTER TABLE timetable_rooms ADD COLUMN IF NOT EXISTS type varchar(30) NOT NULL DEFAULT 'classroom';
      ALTER TABLE timetable_rooms ADD COLUMN IF NOT EXISTS capacity integer;
      ALTER TABLE timetable_slots ADD COLUMN IF NOT EXISTS annee varchar(20) NOT NULL DEFAULT '2026-2027';
      ALTER TABLE timetable_slots ADD COLUMN IF NOT EXISTS alternate_subject varchar(100);
      ALTER TABLE timetable_slots ADD COLUMN IF NOT EXISTS alternate_teacher_id varchar;
      ALTER TABLE timetable_slots ADD COLUMN IF NOT EXISTS notes varchar(500);
      ALTER TABLE timetable_slots ALTER COLUMN annee SET DEFAULT '2026-2027'
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS exam_sessions (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        annee varchar NOT NULL,
        title varchar NOT NULL,
        kind varchar(30) DEFAULT 'exam',
        classe varchar(80),
        subject varchar(120),
        exam_date date NOT NULL,
        start_time varchar(5),
        end_time varchar(5),
        duration_minutes integer,
        status varchar(20) DEFAULT 'draft',
        notes text,
        created_at timestamptz DEFAULT now(),
        updated_at timestamptz DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_exam_sessions_user_annee ON exam_sessions(user_id, annee, exam_date)`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS exam_halls (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        annee varchar NOT NULL,
        name varchar NOT NULL,
        capacity integer NOT NULL,
        building varchar(120),
        floor varchar(80),
        room_type varchar(40) DEFAULT 'classroom',
        is_active boolean DEFAULT true,
        created_at timestamptz DEFAULT now(),
        updated_at timestamptz DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_exam_halls_user_annee ON exam_halls(user_id, annee, is_active)`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS exam_invigilators (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        annee varchar NOT NULL,
        session_id varchar NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
        teacher_id varchar REFERENCES timetable_teachers(id) ON DELETE SET NULL,
        member_id varchar REFERENCES school_members(id) ON DELETE SET NULL,
        name varchar NOT NULL,
        subject varchar(120),
        role varchar(30) DEFAULT 'invigilator',
        created_at timestamptz DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_invigilators_session_name ON exam_invigilators(session_id, name)`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS exam_seating_assignments (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        annee varchar NOT NULL,
        session_id varchar NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
        student_id varchar NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        hall_id varchar NOT NULL REFERENCES exam_halls(id) ON DELETE CASCADE,
        seat_number integer NOT NULL,
        organization_number varchar(60) NOT NULL,
        row_number integer,
        column_number integer,
        created_at timestamptz DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_seating_student_session ON exam_seating_assignments(session_id, student_id)`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_seating_hall_seat ON exam_seating_assignments(session_id, hall_id, seat_number)`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS idx_exam_seating_session_org ON exam_seating_assignments(session_id, organization_number)`);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS student_documents (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_id varchar(64) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        doc_type varchar(40) NOT NULL,
        fields jsonb NOT NULL,
        created_by varchar,
        created_by_name varchar(255),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS "IDX_student_documents_student"
      ON student_documents(student_id, created_at)
    `);
    
    // Manual CCP payment requests (receipt photo + contact → admin approval).
    await db.execute(sql`DO $$ BEGIN CREATE TYPE payment_request_status AS ENUM ('pending','approved','rejected'); EXCEPTION WHEN duplicate_object THEN null; END $$`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS payment_requests (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan varchar(20) NOT NULL,
        amount_dzd integer NOT NULL,
        contact_email varchar(255),
        contact_facebook varchar(255),
        receipt_path varchar(500),
        status payment_request_status NOT NULL DEFAULT 'pending',
        review_note text,
        reviewed_by varchar REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "IDX_payment_requests_user" ON payment_requests(user_id, created_at)`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "IDX_payment_requests_status" ON payment_requests(status)`);

    // Public platform reviews (one per user, moderated before display).
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS reviews (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rating integer NOT NULL,
        comment text NOT NULL,
        audience varchar(40) NOT NULL DEFAULT 'school',
        status varchar(20) NOT NULL DEFAULT 'pending',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_reviews_user" ON reviews(user_id)`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "IDX_reviews_status" ON reviews(status, created_at)`);

    // Global site settings (admin feature flags).
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS site_settings (
        key varchar(100) PRIMARY KEY,
        value text NOT NULL DEFAULT '',
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    // Page-view tracking for the admin activity dashboard.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS page_views (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar REFERENCES users(id) ON DELETE CASCADE,
        path varchar(200) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "IDX_page_views_created" ON page_views(created_at)`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "IDX_page_views_user_created" ON page_views(user_id, created_at)`);

    // Automatic data backups (weekly JSONB snapshots per owner).
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS data_backups (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        data jsonb NOT NULL,
        row_count integer NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "IDX_data_backups_user_created" ON data_backups(user_id, created_at)`);

    // Announcements board + staff attendance
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS announcements (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title varchar(255) NOT NULL,
        body text NOT NULL DEFAULT '',
        priority varchar(20) NOT NULL DEFAULT 'normal',
        audience varchar(20) NOT NULL DEFAULT 'all',
        author_id varchar REFERENCES users(id) ON DELETE SET NULL,
        author_name varchar(255),
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "IDX_announcements_user_created" ON announcements(user_id, created_at)`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS staff_attendance (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        member_id varchar NOT NULL,
        member_name varchar(255) NOT NULL,
        member_role varchar(40) NOT NULL DEFAULT 'teacher',
        date varchar(10) NOT NULL,
        status varchar(20) NOT NULL DEFAULT 'present',
        note varchar(255),
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "IDX_staff_attendance_user_date" ON staff_attendance(user_id, date)`);

    // Saved column mappings for smart Excel import (fingerprint → mapping).
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS excel_import_mappings (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        fingerprint varchar(64) NOT NULL,
        sheet_name varchar(255),
        header_row_index integer NOT NULL DEFAULT 0,
        mapping jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_excel_mapping_user_fp" ON excel_import_mappings(user_id, fingerprint)`);

    // Repair names imported from combined Excel name columns before the parser fix.
    await db.execute(sql`UPDATE students SET nom_prenom = regexp_replace(nom_prenom, '^(.+)\\s+\\1$', '\\1') WHERE nom_prenom ~ '^(.+)\\s+\\1$'`);
    logger.info("Database connection verified");
  } catch (err) {
    if (attempt < MAX_ATTEMPTS) {
      logger.warn({ err, attempt }, `Database probe failed — retrying in ${DELAY_MS / 1000}s (attempt ${attempt}/${MAX_ATTEMPTS})`);
      await new Promise(r => setTimeout(r, DELAY_MS));
      return probeDb(attempt + 1);
    }
    // After all retries, log the error but keep the server running.
    // The production environment will inject the correct DATABASE_URL;
    // the server must stay up so the deployment promote step can succeed.
    logger.error(
      { err },
      "Database connection failed after retries — server will continue running. " +
      "Check DATABASE_URL and ensure the database is reachable. " +
      "DB-dependent routes will return errors until connectivity is restored.",
    );
  }
}

// ── HTTP server ───────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || "8080");

const httpServer = createServer(app);
initSocketIO(httpServer);

httpServer.listen(PORT, "0.0.0.0", () => {
  logger.info({ port: PORT }, "Server listening");
  startNotificationWorker();
  // Probe DB in the background after the port is open so the health check
  // can succeed even while we are still waiting for the database.
  probeDb().catch(() => {/* already logged inside probeDb */});
});
