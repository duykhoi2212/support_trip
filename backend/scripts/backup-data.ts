import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '..');
const projectRoot = path.resolve(backendDir, '..');

dotenv.config({ path: path.join(backendDir, '.env') });

const prisma = new PrismaClient();

function formatTimestamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function sqlLiteral(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number' || typeof val === 'bigint') return String(val);
  if (val instanceof Date) return `'${val.toISOString()}'`;
  const str = String(val);
  if (/[\n\r\t\\]/.test(str)) {
    const escaped = str
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "''")
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t');
    return `E'${escaped}'`;
  }
  return `'${str.replace(/'/g, "''")}'`;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function getGitCommit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function getDbHostSafe(): string {
  try {
    const raw = process.env.DATABASE_URL || '';
    const u = new URL(raw);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return 'unknown';
  }
}

async function main() {
  const now = new Date();
  const stamp = formatTimestamp(now);
  const backupDir = path.join(projectRoot, 'backups', `pre-deploy-${stamp}`);
  const uploadsBackupDir = path.join(backupDir, 'uploads');

  fs.mkdirSync(uploadsBackupDir, { recursive: true });

  console.log(`[Backup] Bắt đầu sao lưu dữ liệu GoX vào: ${backupDir}`);

  // 1. Trích xuất toàn bộ 9 bảng theo đúng thứ tự phụ thuộc khóa ngoại (FK)
  const users = await prisma.user.findMany({ orderBy: { id: 'asc' } });
  const vehicles = await prisma.vehicle.findMany({ orderBy: { id: 'asc' } });
  const trips = await prisma.trip.findMany({ orderBy: { id: 'asc' } });
  const transport_requests = await prisma.transportRequest.findMany({ orderBy: { id: 'asc' } });
  const package_items = await prisma.packageItem.findMany({ orderBy: { id: 'asc' } });
  const violations = await prisma.violation.findMany({ orderBy: { id: 'asc' } });
  const incident_reports = await prisma.incidentReport.findMany({ orderBy: { id: 'asc' } });
  const notifications = await prisma.notification.findMany({ orderBy: { id: 'asc' } });
  const audit_logs = await prisma.auditLog.findMany({ orderBy: { id: 'asc' } });

  const tables: Array<{ name: string; rows: Record<string, unknown>[] }> = [
    { name: 'users', rows: users as unknown as Record<string, unknown>[] },
    { name: 'vehicles', rows: vehicles as unknown as Record<string, unknown>[] },
    { name: 'trips', rows: trips as unknown as Record<string, unknown>[] },
    { name: 'transport_requests', rows: transport_requests as unknown as Record<string, unknown>[] },
    { name: 'package_items', rows: package_items as unknown as Record<string, unknown>[] },
    { name: 'violations', rows: violations as unknown as Record<string, unknown>[] },
    { name: 'incident_reports', rows: incident_reports as unknown as Record<string, unknown>[] },
    { name: 'notifications', rows: notifications as unknown as Record<string, unknown>[] },
    { name: 'audit_logs', rows: audit_logs as unknown as Record<string, unknown>[] },
  ];

  // 2. Lưu định dạng JSON chuẩn (hỗ trợ BigInt -> string an toàn)
  const jsonPayload = {
    meta: {
      exported_at: now.toISOString(),
      git_commit: getGitCommit(),
      source_db: getDbHostSafe(),
      schema_version: 'prisma-gox-v1',
    },
    counts: Object.fromEntries(tables.map((t) => [t.name, t.rows.length])),
    data: Object.fromEntries(tables.map((t) => [t.name, t.rows])),
  };

  const jsonPath = path.join(backupDir, 'database_backup.json');
  fs.writeFileSync(
    jsonPath,
    JSON.stringify(
      jsonPayload,
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
      2
    ),
    'utf8'
  );

  // 3. Sinh tệp SQL chuẩn PostgreSQL 16 (có thể nạp trực tiếp qua psql)
  const sqlLines: string[] = [
    '-- ====================================================================',
    `-- GoX Pre-Deployment PostgreSQL Data Backup`,
    `-- Exported at : ${now.toISOString()}`,
    `-- Git Commit  : ${getGitCommit()}`,
    `-- Source DB   : ${getDbHostSafe()}`,
    '-- Lưu ý: Chạy `npx prisma migrate deploy` trước khi import file này.',
    '-- ====================================================================',
    '',
    'BEGIN;',
    '',
    '-- Xóa sạch dữ liệu cũ theo thứ tự ngược khóa ngoại (nếu khôi phục đè lên DB trống/seed)',
    'TRUNCATE TABLE audit_logs, notifications, incident_reports, violations, package_items, transport_requests, trips, vehicles, users RESTART IDENTITY CASCADE;',
    '',
  ];

  for (const table of tables) {
    sqlLines.push(`-- Table: ${table.name} (${table.rows.length} rows)`);
    for (const row of table.rows) {
      const cols = Object.keys(row);
      const colList = cols.map((c) => `"${c}"`).join(', ');
      const valList = cols.map((c) => sqlLiteral(row[c])).join(', ');
      sqlLines.push(`INSERT INTO "${table.name}" (${colList}) VALUES (${valList});`);
    }
    if (table.rows.length > 0) {
      sqlLines.push(
        `SELECT setval(pg_get_serial_sequence('"${table.name}"', 'id'), COALESCE((SELECT MAX(id) FROM "${table.name}"), 1), true);`
      );
    }
    sqlLines.push('');
  }

  sqlLines.push('COMMIT;');
  sqlLines.push('');

  const sqlPath = path.join(backupDir, 'database_backup.sql');
  fs.writeFileSync(sqlPath, sqlLines.join('\n'), 'utf8');

  // 4. Sao lưu toàn bộ tệp ảnh trong backend/uploads
  const uploadsSrc = path.resolve(backendDir, process.env.UPLOAD_DIR || 'uploads');
  const uploadedFiles: Array<{ name: string; size: number; sha256: string }> = [];
  let totalUploadBytes = 0;

  if (fs.existsSync(uploadsSrc)) {
    const entries = fs.readdirSync(uploadsSrc, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || entry.name === '.gitkeep') continue;
      const srcFile = path.join(uploadsSrc, entry.name);
      const destFile = path.join(uploadsBackupDir, entry.name);
      fs.copyFileSync(srcFile, destFile);
      const stat = fs.statSync(destFile);
      totalUploadBytes += stat.size;
      uploadedFiles.push({
        name: entry.name,
        size: stat.size,
        sha256: sha256File(destFile),
      });
    }
  }

  // 5. Sao lưu bản local của backend/.env (thư mục backups/ đã nằm trong .gitignore)
  const envSrc = path.resolve(backendDir, '.env');
  let envBackedUp = false;
  if (fs.existsSync(envSrc)) {
    fs.copyFileSync(envSrc, path.join(backupDir, 'backend.env.bak'));
    envBackedUp = true;
  }

  // 6. Ghi tệp manifest.json kiểm chứng tính toàn vẹn
  const manifest = {
    backup_id: `pre-deploy-${stamp}`,
    created_at: now.toISOString(),
    git_commit: getGitCommit(),
    source_db: getDbHostSafe(),
    database: {
      counts: jsonPayload.counts,
      total_records: tables.reduce((acc, t) => acc + t.rows.length, 0),
      files: {
        json: {
          name: 'database_backup.json',
          size_bytes: fs.statSync(jsonPath).size,
          sha256: sha256File(jsonPath),
        },
        sql: {
          name: 'database_backup.sql',
          size_bytes: fs.statSync(sqlPath).size,
          sha256: sha256File(sqlPath),
        },
      },
    },
    uploads: {
      file_count: uploadedFiles.length,
      total_bytes: totalUploadBytes,
      files: uploadedFiles,
    },
    env_backed_up: envBackedUp,
  };

  const manifestPath = path.join(backupDir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  console.log('[Backup] Hoàn tất sao lưu!');
  console.log(JSON.stringify({
    backupDir,
    counts: jsonPayload.counts,
    totalRecords: manifest.database.total_records,
    uploadFiles: uploadedFiles.length,
    uploadSizeMB: Number((totalUploadBytes / (1024 * 1024)).toFixed(2)),
    envBackedUp,
  }, null, 2));
}

main()
  .catch((err) => {
    console.error('[Backup] Lỗi khi sao lưu dữ liệu:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
