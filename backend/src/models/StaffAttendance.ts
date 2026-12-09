import mongoose, { Schema, Document } from 'mongoose';

export type AttendanceStatus = 'present' | 'absent' | 'half_day' | 'leave';

export interface IStaffAttendance extends Document {
  staffId: mongoose.Types.ObjectId;
  partnerId: mongoose.Types.ObjectId;
  theatreId: mongoose.Types.ObjectId;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  checkInTime?: string;
  checkOutTime?: string;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const StaffAttendanceSchema = new Schema<IStaffAttendance>(
  {
    staffId: { type: Schema.Types.ObjectId, ref: 'PartnerStaff', required: true, index: true },
    partnerId: { type: Schema.Types.ObjectId, ref: 'Partner', required: true, index: true },
    theatreId: { type: Schema.Types.ObjectId, ref: 'Theatre', required: true, index: true },
    date: { type: String, required: true, index: true },
    status: { type: String, enum: ['present', 'absent', 'half_day', 'leave'], default: 'present' },
    checkInTime: { type: String },
    checkOutTime: { type: String },
    note: { type: String, trim: true },
  },
  { timestamps: true, collection: 'staffAttendance' }
);

StaffAttendanceSchema.index({ staffId: 1, date: 1 }, { unique: true });

export const StaffAttendance = mongoose.model<IStaffAttendance>('StaffAttendance', StaffAttendanceSchema);
