const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// READ-ONLY mirror of driveinnovate/server's di_user_package_feature_off — a
// feature switched off for one account inside a package it holds.
const UserPackageFeatureOff = sequelize.define('UserPackageFeatureOff', {
  id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
  userId: { type: DataTypes.INTEGER, allowNull: false },
  packageId: { type: DataTypes.INTEGER, allowNull: false },
  featureId: { type: DataTypes.INTEGER, allowNull: false },
}, {
  tableName: 'di_user_package_feature_off',
  underscored: true,
  timestamps: false,
});

module.exports = UserPackageFeatureOff;
