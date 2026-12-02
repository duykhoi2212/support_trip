import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../middlewares/auth.js';
import { RequestService } from './service.js';
import { persistUploadedImage } from '../file-storage/storage.js';
import {
  createRideRequestSchema,
  createPackageRequestSchema,
  rejectRequestSchema,
  cancelRequestSchema,
  updateProgressSchema,
  reportIssueSchema,
} from './schema.js';

export class RequestController {
  /**
   * Tạo yêu cầu đi nhờ xe (User)
   */
  static async createRide(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const input = createRideRequestSchema.parse(req.body);
      const request = await RequestService.createRideRequest(userId, input);
      res.status(201).json({
        success: true,
        data: request,
        message: 'Gửi yêu cầu đi nhờ xe thành công, vui lòng chờ tài xế xét duyệt.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Tạo yêu cầu gửi đồ (User)
   */
  static async createPackage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      if (req.file) {
        req.body.photo_url = await persistUploadedImage(req.file, 'packages');
      }
      const input = createPackageRequestSchema.parse(req.body);
      const request = await RequestService.createPackageRequest(userId, input);
      res.status(201).json({
        success: true,
        data: request,
        message: 'Gửi yêu cầu gửi hàng thành công, vui lòng chờ tài xế xét duyệt.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Xem danh sách yêu cầu của tôi (User)
   */
  static async getMine(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const requests = await RequestService.getMyRequests(userId);
      res.json({
        success: true,
        data: requests,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Xem lịch sử các yêu cầu đã kết thúc (User)
   */
  static async getUserHistory(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const query = {
        status: req.query.status as string | undefined,
        type: req.query.type as string | undefined,
        from_date: req.query.from_date as string | undefined,
        to_date: req.query.to_date as string | undefined,
      };
      const result = await RequestService.getUserHistory(userId, query);
      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Tài xế xem danh sách yêu cầu trên chuyến xe (Driver)
   */
  static async getTripRequests(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const driverId = req.user!.id;
      const tripId = BigInt(req.params.tripId);
      const requests = await RequestService.getTripRequests(driverId, tripId);
      res.json({
        success: true,
        data: requests,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Tài xế chấp nhận yêu cầu (Driver)
   */
  static async accept(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const driverId = req.user!.id;
      const requestId = BigInt(req.params.id);
      const result = await RequestService.acceptRequest(driverId, requestId);
      res.json({
        success: true,
        data: result,
        message: 'Đã chấp nhận yêu cầu vận chuyển.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Tài xế từ chối yêu cầu (Driver)
   */
  static async reject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const driverId = req.user!.id;
      const requestId = BigInt(req.params.id);
      const input = rejectRequestSchema.parse(req.body);
      const result = await RequestService.rejectRequest(driverId, requestId, input);
      res.json({
        success: true,
        data: result,
        message: 'Đã từ chối yêu cầu vận chuyển.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Người dùng hủy yêu cầu (User)
   */
  static async cancel(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const requestId = BigInt(req.params.id);
      const input = cancelRequestSchema.parse(req.body);
      const result = await RequestService.cancelRequest(userId, requestId, input);
      res.json({
        success: true,
        data: result,
        message: 'Đã hủy yêu cầu vận chuyển thành công.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Tài xế bắt đầu chuyến xe (Driver)
   */
  static async startTrip(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const driverId = req.user!.id;
      const tripId = BigInt(req.params.tripId);
      const result = await RequestService.startTrip(driverId, tripId);
      res.json({
        success: true,
        data: result,
        message: 'Chuyến xe đã chính thức bắt đầu khởi hành.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Tài xế cập nhật tiến trình đón/trả/giao hàng (Driver)
   */
  static async updateProgress(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const driverId = req.user!.id;
      const requestId = BigInt(req.params.id);
      const input = updateProgressSchema.parse(req.body);
      const result = await RequestService.updateProgress(driverId, requestId, input);
      res.json({
        success: true,
        data: result,
        message: 'Cập nhật tiến trình thành công.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Tài xế kết thúc chuyến xe (Driver)
   */
  static async completeTrip(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const driverId = req.user!.id;
      const tripId = BigInt(req.params.tripId);
      const result = await RequestService.completeTrip(driverId, tripId);
      res.json({
        success: true,
        data: result,
        message: 'Chuyến xe đã hoàn thành toàn bộ hành trình.',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Đón đủ tất cả khách và nhận đủ kiện hàng lên xe (Batch Pickup)
   */
  static async pickupAll(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const driverId = req.user!.id;
      const tripId = BigInt(req.params.tripId);
      const result = await RequestService.pickupAll(driverId, tripId);
      res.json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Trả đủ tất cả khách và giao đủ kiện hàng (Batch Dropoff)
   */
  static async dropoffAll(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const driverId = req.user!.id;
      const tripId = BigInt(req.params.tripId);
      const result = await RequestService.dropoffAll(driverId, tripId);
      res.json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Dashboard Tổng quan Người dùng (USER)
   */
  static async getUserDashboard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const result = await RequestService.getUserDashboard(userId);
      res.json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Tài xế báo cáo sự cố từng yêu cầu (Khách vắng mặt, không liên lạc được...)
   */
  static async reportIssue(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const driverId = req.user!.id;
      const requestId = BigInt(req.params.id);
      const input = reportIssueSchema.parse(req.body);
      const result = await RequestService.reportIssue(driverId, requestId, input);
      res.json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      next(error);
    }
  }
}
