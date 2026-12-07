const { DataTypes, Model } = require('sequelize');
const { sequelizeDB1 } = require('../config/sequelize');

class SyncApiKey extends Model {}

SyncApiKey.init({
    name: {
        type: DataTypes.STRING(100),
        allowNull: false
    },
    keyHash: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true
    },
    companyIds: {
        type: DataTypes.TEXT,
        allowNull: false,
        get() {
            const raw = this.getDataValue('companyIds');
            if (!raw) return [];
            return raw.split(',').map(Number).filter(Boolean);
        },
        set(value) {
            this.setDataValue('companyIds', Array.isArray(value) ? value.join(',') : String(value));
        }
    },
    isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    }
}, {
    sequelize: sequelizeDB1,
    tableName: 'syncApiKey',
    timestamps: true
});

module.exports = SyncApiKey;
