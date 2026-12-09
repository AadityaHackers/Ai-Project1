import mongoose from 'mongoose';

const tenantSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
  settings: { type: mongoose.Schema.Types.Mixed, default: {} },
  retentionPolicy: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true, versionKey: false });

export const Tenant = mongoose.model('Tenant', tenantSchema);
