const { sequelizeDB1 } = require('../config/sequelize');
const { DataTypes } = require('sequelize');

const OhcOpdSync = sequelizeDB1.define('ohcOpdSync', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
    },
    patientId: {
        type: DataTypes.INTEGER,
        allowNull: false,
    },
    companyId: {
        type: DataTypes.INTEGER,
        allowNull: false,
    },
    opdInfo: {
        type: DataTypes.JSON,
        allowNull: true,
    },
    opdInfoDetails: {
        type: DataTypes.JSON,
        allowNull: true,
    },
    doctorOpd: {
        type: DataTypes.JSON,
        allowNull: true,
    },
    doctorOpdDetails: {
        type: DataTypes.JSON,
        allowNull: true,
    },
    consumptionRegister: {
        type: DataTypes.JSON,
        allowNull: true,
    },
    isActive: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
    },
    isDeleted: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
    },
}, {
    tableName: 'ohcOpdSync',
    timestamps: true,
});

module.exports = OhcOpdSync;
