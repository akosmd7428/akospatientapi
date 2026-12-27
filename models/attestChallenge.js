const { DataTypes, Model } = require('sequelize');
const { sequelizeDB1 } = require('../config/sequelize');

class AttestChallenge extends Model {}

AttestChallenge.init({
    challengeToken: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true
    },
    challenge: {
        type: DataTypes.STRING(64),
        allowNull: false
    },
    patientId: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    purpose: {
        type: DataTypes.ENUM('attestation', 'assertion'),
        allowNull: false
    },
    consumedAt: {
        type: DataTypes.DATE,
        allowNull: true
    },
    expiresAt: {
        type: DataTypes.DATE,
        allowNull: false
    }
}, {
    sequelize: sequelizeDB1,
    tableName: 'attest_challenges',
    timestamps: true,
    updatedAt: false,
    indexes: [
        { fields: ['patientId'] },
        { fields: ['expiresAt'] }
    ]
});

module.exports = AttestChallenge;
