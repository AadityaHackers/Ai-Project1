import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  role: {
    type: String,
    enum: ['admin', 'sales_manager', 'sales_representative', 'marketing_manager'],
    default: 'admin',
    required: true
  },
  status: { type: String, enum: ['active', 'disabled'], default: 'active', index: true },
  assignedCompanyIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Company' }],
  lastLoginAt: { type: Date, default: null }
}, { timestamps: true, versionKey: false });

userSchema.index({ tenantId: 1, email: 1 }, { unique: true });

export const User = mongoose.model('User', userSchema);
