const { DataTypes, Model } = require('sequelize');
const { sequelizeDB1 } = require('../config/sequelize');

class DeviceAttestation extends Model {}

DeviceAttestation.init({
    patientId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    keyId: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true
    },
    publicKey: {
        type: DataTypes.TEXT,
        allowNull: false
    },
    counter: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        defaultValue: 0
    },
    receipt: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    environment: {
        type: DataTypes.ENUM('production', 'development'),
        allowNull: false,
        defaultValue: 'production'
    },
    deviceLabel: {
        type: DataTypes.STRING(100),
        allowNull: true
    },
    revokedAt: {
        type: DataTypes.DATE,
        allowNull: true
    }
}, {
    sequelize: sequelizeDB1,
    tableName: 'device_attestations',
    timestamps: true,
    indexes: [
        { fields: ['patientId'] }
    ]
});

module.exports = DeviceAttestation;
