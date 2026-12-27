const { QueryTypes } = require('sequelize');
const { sequelizeDB1 } = require('../config/sequelize');
const MchemistPurchase = require('../models/mchemistPurchase');
const MchemistPurchaseItem = require('../models/mchemistPurchaseItem');
const CommonHelper = require('../helpers/commonHelper');
const { STATUS_CODE } = require('../config/constant');
const { messages } = require('../config/language');

const syncPurchase = async (req, res) => {
    try {
        const body = req.body;

        if (!body || !body.order_id) {
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_400_BAD_REQUEST, 'order_id is required');
        }

        const record = await MchemistPurchase.create({
            booking_id: body.booking_id,
            appointment_id: body.appointment_id,
            customer_id: body.customer_id,
            customer_name: body.customer_name,
            mobile_number: body.mobile_number,
            api_customer_id: body.api_customer_id,
            appointment_date_time: body.appointment_date_time,
            event_timestamp: body.event_timestamp,
            booking_source: body.booking_source,
            service_type: body.service_type,
            status: body.status,
            status_text: body.status_text,
            comment: body.comment,
            provider_id: body.provider_id,
            provider_name: body.provider_name,
            provider_branch: body.provider_branch,
            provider_address: body.provider_address,
            type: body.type,
            vendorType: body.vendorType,
            payment: body.payment,
            order_id: body.order_id,
            ordered_for_name: body.ordered_for_name,
            order_type: body.order_type,
            vendor_name: body.vendor_name,
            status_description: body.status_description,
            partner_status: body.partner_status,
            order_items: body.order_items,
            total_amount: body.total_amount,
            total_selling_price: body.total_selling_price,
            total_discount: body.total_discount,
            tracking_url: body.tracking_url,
            tracking_partner: body.tracking_partner,
            tracking_number: body.tracking_number,
            eta_from: body.eta_from,
            eta_to: body.eta_to,
            address: body.address,
            city: body.city,
            pincode: body.pincode,
            state: body.state,
            split_details: body.split_details,
            order_details: body.order_details,
            availed_care_plans: body.availed_care_plans,
            total_care_plan_value: body.total_care_plan_value,
            raw_payload: body,
        });

        const items = Array.isArray(body.order_items) ? body.order_items : [];
        if (items.length) {
            await MchemistPurchaseItem.bulkCreate(
                items.map(item => ({
                    purchase_id: record.id,
                    name: item.name,
                    quantity: item.quantity,
                    mrp: item.mrp,
                    offered_price: item.offered_price,
                    product_id: item.product_id,
                }))
            );
        }

        return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_201_CREATED, 'Purchase synced successfully', {
            purchase_id: record.id,
            items_count: items.length,
        });
    } catch (error) {
        console.error('mchemist sync error:', error.message);
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, 'Failed to sync purchase');
    }
};

const getPurchaseHistory = async (req, res) => {
    try {
        const patientId = req.selectedPatientId;

        const [patientRow] = await sequelizeDB1.query(
            'SELECT member_id FROM patient WHERE id = :patientId LIMIT 1',
            { replacements: { patientId }, type: QueryTypes.SELECT }
        );

        if (!patientRow || !patientRow.member_id) {
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, {
                purchases: [],
                care_plan_availed: false,
            });
        }

        const memberId = patientRow.member_id;

        const purchases = await MchemistPurchase.findAll({
            where: { api_customer_id: memberId },
            order: [['createdAt', 'DESC']],
            include: [{
                model: MchemistPurchaseItem,
                as: 'items',
            }],
        });

        const carePlanAvailed = purchases.some(
            p => p.service_type === 'client_pharmacy_avail' && p.status === 'success' && p.availed_care_plans && p.availed_care_plans.length > 0
        );

        return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, {
            purchases,
            care_plan_availed: carePlanAvailed,
            member_id: memberId,
        });
    } catch (error) {
        console.error('mchemist purchase history error:', error.message);
        return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
    }
};

module.exports = { syncPurchase, getPurchaseHistory };
