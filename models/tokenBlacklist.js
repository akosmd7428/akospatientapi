const { DataTypes, Model } = require('sequelize');
const { sequelizeDB1 } = require('../config/sequelize');

class TokenBlacklist extends Model {}

TokenBlacklist.init({
    tokenHash: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true
    },
    expiresAt: {
        type: DataTypes.DATE,
        allowNull: false
    }
}, {
    sequelize: sequelizeDB1,
    tableName: 'tokenBlacklist',
    timestamps: true,
    updatedAt: false
});

module.exports = TokenBlacklist;
