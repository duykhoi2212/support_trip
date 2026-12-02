import { v2 as cloudinary } from 'cloudinary';
import { config } from '../../config/index.js';
import { AppError } from '../../middlewares/errorHandler.js';

let isConfigured = false;

export function isCloudinaryEnabled(): boolean {
  return Boolean(
    config.CLOUDINARY_CLOUD_NAME &&
      config.CLOUDINARY_API_KEY &&
      config.CLOUDINARY_API_SECRET
  );
}

function ensureCloudinaryConfigured(): void {
  if (isConfigured) return;
  cloudinary.config({
    cloud_name: config.CLOUDINARY_CLOUD_NAME,
    api_key: config.CLOUDINARY_API_KEY,
    api_secret: config.CLOUDINARY_API_SECRET,
    secure: true,
  });
  isConfigured = true;
}

/**
 * Lưu trữ ảnh đã upload:
 * - Nếu đã cấu hình Cloudinary (Production Free Cloud như Render): đẩy buffer trực tiếp lên Cloudinary CDN và trả về URL HTTPS vĩnh viễn.
 * - Nếu chưa cấu hình (Local Dev / VPS Docker Volume): trả về đường dẫn tương đối `/uploads/<filename>`.
 */
export async function persistUploadedImage(
  file: Express.Multer.File,
  subfolder: 'avatars' | 'vehicles' | 'packages' | 'misc' = 'misc'
): Promise<string> {
  if (!isCloudinaryEnabled()) {
    return `/uploads/${file.filename}`;
  }

  ensureCloudinaryConfigured();

  const targetFolder = `${config.CLOUDINARY_FOLDER || 'gox'}/${subfolder}`;

  return new Promise<string>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: targetFolder,
        resource_type: 'image',
        transformation: [{ quality: 'auto', fetch_format: 'auto' }],
      },
      (error, result) => {
        if (error || !result?.secure_url) {
          return reject(
            new AppError(
              502,
              'CLOUD_UPLOAD_FAILED',
              'Không thể tải ảnh lên máy chủ lưu trữ đám mây. Vui lòng thử lại sau.'
            )
          );
        }
        resolve(result.secure_url);
      }
    );

    if (file.buffer) {
      stream.end(file.buffer);
    } else if (file.path) {
      cloudinary.uploader
        .upload(file.path, {
          folder: targetFolder,
          resource_type: 'image',
        })
        .then((res) => resolve(res.secure_url))
        .catch(() =>
          reject(
            new AppError(
              502,
              'CLOUD_UPLOAD_FAILED',
              'Không thể tải ảnh lên máy chủ lưu trữ đám mây. Vui lòng thử lại sau.'
            )
          )
        );
    } else {
      reject(new AppError(400, 'FILE_MISSING', 'Dữ liệu tệp hình ảnh không hợp lệ.'));
    }
  });
}

/**
 * Tiện ích tải một tệp ảnh trên đĩa cục bộ lên Cloudinary (phục vụ script di trú dữ liệu cũ)
 */
export async function uploadLocalFileToCloudinary(
  localFilePath: string,
  publicId?: string,
  subfolder = 'migrated'
): Promise<string> {
  if (!isCloudinaryEnabled()) {
    throw new Error('Thiếu cấu hình CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET.');
  }
  ensureCloudinaryConfigured();
  const targetFolder = `${config.CLOUDINARY_FOLDER || 'gox'}/${subfolder}`;
  const res = await cloudinary.uploader.upload(localFilePath, {
    folder: targetFolder,
    public_id: publicId,
    overwrite: true,
    resource_type: 'image',
  });
  return res.secure_url;
}
