import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { AppError } from '../../middlewares/errorHandler.js';
import { config } from '../../config/index.js';
import { isCloudinaryEnabled } from './storage.js';

// Đường dẫn tuyệt đối chuẩn xác đến thư mục uploads ở gốc backend
export const uploadDir = path.resolve(process.cwd(), config.UPLOAD_DIR || 'uploads');

// Đảm bảo thư mục uploads luôn tồn tại (cho chế độ lưu trữ đĩa cục bộ / VPS)
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Chế độ lưu trữ song song: dùng memoryStorage khi bật Cloudinary (PaaS Free), ngược lại dùng diskStorage
const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    // Đặt tên tệp: timestamp-random.ext
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uniqueSuffix}${ext}`);
  },
});

const storage = isCloudinaryEnabled() ? multer.memoryStorage() : diskStorage;

// Bộ lọc định dạng tệp (chỉ chấp nhận JPG, JPEG, PNG, WEBP)
const fileFilter = (
  _req: any,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
  if (allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new AppError(
        400,
        'INVALID_FILE_TYPE',
        'Định dạng ảnh không hợp lệ. Chỉ chấp nhận các tệp JPG, PNG, WEBP.'
      )
    );
  }
};

// Giới hạn dung lượng tối đa theo cấu hình môi trường (mặc định 5MB)
const maxFileSizeBytes = (config.MAX_FILE_SIZE_MB || 5) * 1024 * 1024;

export const uploadImage = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: maxFileSizeBytes,
  },
});
