const { DataTypes } = require('sequelize');
const { sequelizeDB1 } = require('../config/sequelize');

const MchemistPurchase = sequelizeDB1.define('mchemist_purchases', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  booking_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  appointment_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  customer_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  customer_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  mobile_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  api_customer_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  appointment_date_time: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  event_timestamp: {
    type: DataTypes.BIGINT,
    allowNull: true,
  },
  booking_source: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  service_type: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  status_text: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  comment: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  provider_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  provider_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  provider_branch: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  provider_address: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  type: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  vendorType: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  payment: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  order_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  ordered_for_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  order_type: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  vendor_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  status_description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  partner_status: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  order_items: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  total_amount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  total_selling_price: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  total_discount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  tracking_url: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  tracking_partner: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  tracking_number: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  eta_from: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  eta_to: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  city: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  pincode: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  state: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  split_details: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  order_details: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  availed_care_plans: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  total_care_plan_value: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  raw_payload: {
    type: DataTypes.JSON,
    allowNull: true,
  },
}, {
  tableName: 'mchemist_purchases',
  timestamps: true,
});

const MchemistPurchaseItem = require('./mchemistPurchaseItem');

MchemistPurchase.hasMany(MchemistPurchaseItem, { as: 'items', foreignKey: 'purchase_id' });
MchemistPurchaseItem.belongsTo(MchemistPurchase, { foreignKey: 'purchase_id' });

module.exports = MchemistPurchase;
