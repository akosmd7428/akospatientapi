const { DataTypes } = require('sequelize');
const { sequelizeDB1 } = require('../config/sequelize');

const MchemistPurchaseItem = sequelizeDB1.define('mchemist_purchase_items', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  purchase_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  mrp: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  offered_price: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  product_id: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  tableName: 'mchemist_purchase_items',
  timestamps: false,
});

module.exports = MchemistPurchaseItem;
