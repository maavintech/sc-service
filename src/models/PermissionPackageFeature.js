const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// READ-ONLY mirror of driveinnovate/server's di_permission_package_feature —
// what a package contains. See src/services/permissionResolver.js.
const PermissionPackageFeature = sequelize.define('PermissionPackageFeature', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  packageId: { type: DataTypes.INTEGER, allowNull: false },
  featureId: { type: DataTypes.INTEGER, allowNull: false },
}, {
  tableName: 'di_permission_package_feature',
  underscored: true,
  timestamps: false,
});

module.exports = PermissionPackageFeature;
