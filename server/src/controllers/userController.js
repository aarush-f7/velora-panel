import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { recordAuditLog } from '../utils/audit.js';

export async function listUsers(req, res, next) {
  try {
    const users = await User.find().sort({ createdAt: -1 });
    return res.status(200).json({
      users: users.map((user) => user.toSafeJSON()),
    });
  } catch (error) {
    return next(error);
  }
}

export async function deleteUser(req, res, next) {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    if (req.user._id.toString() === id) {
      return res.status(400).json({ message: 'You cannot delete your own account' });
    }

    const deletedUser = await User.findByIdAndDelete(id);
    if (!deletedUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    await recordAuditLog({
      actor: req.user,
      action: 'user.deleted',
      entityType: 'User',
      entityId: deletedUser._id,
      metadata: {
        deletedRole: deletedUser.role,
      },
    }).catch(() => {});

    return res.status(200).json({
      message: 'User deleted successfully',
      user: deletedUser.toSafeJSON(),
    });
  } catch (error) {
    return next(error);
  }
}
