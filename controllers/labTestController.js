const LabTestService = require('../services/labTestService');
const CommonHelper = require('../helpers/commonHelper');
const { messages } = require('../config/language');
const { STATUS_CODE } = require('../config/constant');
const LabOrder = require('../models/labOrder');
const LabTestPrescription = require('../models/labTestPrescriptions');
const { ROLES } = require('../middleware/authorize');
// care navigator lab notifications: statuses the service handles + per patient limit
const LAB_NOTIFY_STATUSES = ['confirmed', 'cancelled', 'Completed', 'Report Generated', 'Reschedule'];
const LAB_NOTIFY_MAX = 5;
const LAB_NOTIFY_WINDOW_MS = 10 * 60 * 1000;
const labNotifyAttempts = new Map();

class labTestController {
    static async getPackagesAndTests(req, res) {
        try {
            const { companyId, search } = req.query;
            // only the price list of a company the patient belongs to
            if (!(await LabTestService.isPatientCompany(req.selectedPatientId, companyId))) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, "Invalid company");
            }
            const result = await LabTestService.getPackagesAndTests(companyId, search);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, { result });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async uploadPrescription(req, res) {
        try {
            const { prescriptionFile, notes } = req.body;
            const patientId = req.selectedPatientId; // always the logged-in user, never a patientId sent by the app

            const prescription = await LabTestService.uploadPrescription({ prescriptionFile, notes, patientId });
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.prescriptionUpload, { prescription });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }
  
    static async addToCart(req, res) {
        try {
           // console.log(req.body,"card Item");
            const { type, mode, referenceId, companyId,labId,labType,code} = req.body;
            const patientId = req.selectedPatientId; // always the logged-in user, never a patientId sent by the app
            // the cart company decides prices and free packages, it has to be the patient's company
            if (!(await LabTestService.isPatientCompany(patientId, companyId))) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, "Invalid company");
            }

            const cartItem = await LabTestService.addToCart({ patientId, type, mode, referenceId, companyId, labId, labType, code });
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.itemAddedToCart, { cartItem });
        } catch (error) {
            if (error.statusCode) {
                return CommonHelper.sendError(res, error.statusCode, error.message);
            }
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async getAllActiveCities(req, res) {
        try {
            const cities = await LabTestService.getAllActiveCities();
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.citiesFetched, { cities });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async getLabDetailsByCart(req, res) {
        try {
            const { companyId, cityName } = req.body;
            const patientId = req.selectedPatientId; // always the logged-in user, never a patientId sent by the app

            const labDetails = await LabTestService.getLabDetailsByCart(companyId, patientId, cityName);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.labDetailsFetched, { labDetails });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async getCartDetailsByPatientId(req, res) {
        try {
            const patientId = req.selectedPatientId; // always the logged-in user, never a patientId sent by the app

            const cartDetails = await LabTestService.getCartDetailsByPatientId(patientId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.cartDetailsFetched, { cartDetails });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async getUnpaidLabForItem(req, res) {
        try {
            const patientId = req.selectedPatientId; // always the logged-in user, never a patientId sent by the app

            const cartDetails = await LabTestService.getUnpaidLabDetails(patientId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.cartDetailsFetched, { cartDetails });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async getBranchesByLabAndCity(req, res) {
        try {
            const { labId, labCityId } = req.body;

            const branches = await LabTestService.getBranchesByLabAndCity(labId, labCityId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.branchesFetched, { branches });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }
    

    static async getTestsAndPackagesByLab(req, res) {
        try {
            const { companyId, search, labId, cartId } = req.body;
            if (!(await LabTestService.isPatientCompany(req.selectedPatientId, companyId))) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, "Invalid company");
            }
            if (cartId && !(await LabTestService.getOwnedCart(cartId, req.selectedPatientId))) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.cartNotFound);
            }

            const result = await LabTestService.getTestsAndPackagesByLab(companyId, search, labId, cartId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, result);
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async getTestOrPackageDetails(req, res) {
        try {
            const { id, type } = req.body;

            const result = await LabTestService.getTestOrPackageDetails(parseInt(id, 10), parseInt(type, 10));

            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, { result });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async removeCartItem(req, res) {
        try {
            const { cartId } = req.params;

            const result = await LabTestService.removeCartItem(cartId, req.selectedPatientId);

            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.cartItemRemoved, result);
        } catch (error) {
            if (error.statusCode) {
                return CommonHelper.sendError(res, error.statusCode, error.message);
            }
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async removeCart(req, res) {
        try {
            const { cartId } = req.params;

            const result = await LabTestService.removeCart(cartId, req.selectedPatientId);
            if (!result) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.cartNotFound);
            }

            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.cartItemsRemoved, result);
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async getPrescriptionUrl(req, res) {
        try {
            // a patient only sees their own, a care navigator a patient of their companies
            let patientId = req.selectedPatientId;
            if (req.user.role === ROLES.CARE_NAVIGATOR) {
                patientId = parseInt(req.params.patientId, 10);
                if (!patientId || !(await LabTestService.isPatientInCareScope(patientId, req.careCompanyIds))) {
                    return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, "Access denied");
                }
            }
            const prescription = await LabTestService.getPrescriptionUrl(patientId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.prescriptionFetched, { prescription });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async deletePrescription(req, res) {
        try {
            const { prescriptionId } = req.params;
            const prescriptionRow = await LabTestPrescription.findOne({
                where: { id: prescriptionId, isActive: true, isDeleted: false },
                attributes: ['id', 'patientId'],
            });
            // patient: own prescription, care navigator: prescription of a patient in their companies
            const allowed = !!prescriptionRow && (req.user.role === ROLES.CARE_NAVIGATOR
                ? await LabTestService.isPatientInCareScope(prescriptionRow.patientId, req.careCompanyIds)
                : Number(prescriptionRow.patientId) === Number(req.selectedPatientId));
            if (!allowed) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, "Prescription not found");
            }
            await LabTestService.deletePrescription(prescriptionId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.prescriptionDeleted);
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async createLabOrder(req, res) {
        try {
            // always the logged-in user; only whitelisted fields, items checked against the cart and the price list
            const orderData = await LabTestService.prepareLabOrder(req.body, req.selectedPatientId);
            const labOrder = await LabTestService.createLabOrder(orderData);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.orderCreated, { labOrder });
        } catch (error) {
            if (error.statusCode) {
                return CommonHelper.sendError(res, error.statusCode, error.message);
            }
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async getLabOrdersByPatient(req, res) {
        try {
            const { orderId } = req.params;
            // only the logged-in patient's own order
            const order = await LabOrder.findOne({ where: { id: orderId, patientId: req.selectedPatientId, isDeleted: false }, attributes: ['id'] });
            if (!order) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.labOrderNotFound);
            }
            const labOrders = await LabTestService.getLabOrdersByPatientId(orderId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.ordersFetched, { labOrders });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async updateLabOrder(req, res) {
        try {
            const { orderId, totalPrice, bookingDate, bookingTime, bookingAddress, slotId, availableSlotId } = req.body;
            // only the logged-in patient's own order; 404 (not 403) so other patients' order ids are not revealed
            const order = await LabOrder.findOne({
                where: { id: orderId, patientId: req.selectedPatientId, isDeleted: false },
                attributes: ['id'],
            });
            if (!order) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.labOrderNotFound);
            }
            // totalPrice is accepted but ignored, the amount is worked out on the server at payment time
            const updateData = {
                "bookingDate": bookingDate,
                "bookingTime": bookingTime,
                "bookingAddress": bookingAddress,
                "slotId":slotId,
                "availableSlotId":availableSlotId
            }
            const result = await LabTestService.updateLabOrder(orderId, updateData);
            if (result[0] === 0) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND,messages.labOrderNotFound );
            }
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.labOrderUpdated, { result });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async updateLabId(req, res) {
        try {
            const { cartId, labId, labBranchId, labCityName, subCityId } = req.body;
            const updateData = {
                "labId": labId,
                "labBranchId": labBranchId,
                "labCityName" : labCityName,
                // set for sub-city radiology carts, cleared when a lab/branch is chosen
                "subCityId": subCityId ? Number(subCityId) : null
            }
            const result = await LabTestService.updateCart(cartId, updateData, req.selectedPatientId);
            if (result[0] === 0) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND,messages.cartNotFound );
            }
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.cartUpdated, { result });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }    

    static async getLabOrders(req, res) {
        const patientId = req.selectedPatientId;

        try {
            if (req.params.patientId && Number(req.params.patientId) !== patientId) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, messages.accessForbidden);
            }
            const data = await LabTestService.getLabOrdersByPatient(patientId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.labTestsFetched, { data });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);

        }
    };

    static async getLabDetail(req, res) {
        const cartId = req.params.cartId;
    
        try {
            if (!(await LabTestService.getOwnedCart(cartId, req.selectedPatientId))) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.cartNotFound);
            }
            const data = await LabTestService.getLabDetail(cartId);
            const cartDetails = await LabTestService.getCartDetailsByCart(cartId);

            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.labTestsFetched, { data, cartDetails });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    };

    // patient reschedules their own booked lab test
    static async rescheduleLabOrder(req, res) {
        try {
            const orderId = parseInt(req.body.orderId, 10);
            if (!orderId || orderId < 1) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, "Valid orderId is required");
            }
            const { bookingDate, bookingTime } = req.body;
            const result = await LabTestService.rescheduleLabOrder(orderId, req.selectedPatientId, bookingDate, bookingTime);
            if (result.status !== 200) {
                return CommonHelper.sendError(res, result.status, result.message);
            }
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, result.message, { labOrder: result.order });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    // item prices for a sub-city cart (no lab selected)
    static async getSubCityCartPrices(req, res) {
        try {
            const cartId = parseInt(req.params.cartId, 10);
            if (!cartId || cartId < 1) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, "Valid cartId is required");
            }
            const cartDetails = await LabTestService.getSubCityCartPrices(cartId, req.selectedPatientId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, { cartDetails });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async paymentStatus(req, res){
        //console.log(req.body,"==== payment");
        try {
            const { cartId, orderId, status, response } = req.body;
            // only the logged-in patient's own order
            const order = await LabOrder.findOne({
                where: { id: orderId, patientId: req.selectedPatientId, isDeleted: false },
                attributes: ['id', 'paymentStatus'],
            });
            if (!order) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.labOrderNotFound);
            }
            if (status != "success" && status != "failed") {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.paymentFailed);
            }
            if (status == "success") {
                // never trust the app: the razorpay signature must match the razorpay order created for this lab order
                const verified = await LabTestService.verifyLabOrderPayment(order.id, response);
                if (!verified) {
                    return CommonHelper.sendError(res, STATUS_CODE.HTTP_402_PAYMENT_REQUIRED, messages.paymentFailed, {});
                }
                if (order.paymentStatus == "paid") {
                    await LabTestService.removeCart(cartId, req.selectedPatientId);
                    return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.bookingConfirmed);
                }
            } else if (order.paymentStatus == "paid") {
                // a failed attempt must not undo a completed payment
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_402_PAYMENT_REQUIRED, messages.paymentFailed, {});
            }
            let updateData;
            if(status == "failed"){
                updateData = {
                "isPaid": false,
                    "orderStatus": "pending",
                    "paymentStatus": "failed"
                }
            }
            if(status == "success"){
                updateData = {
                    "isPaid": true,
                    "orderStatus": "Payment Completed",
                    "paymentStatus": "paid"
                }
            }      
            const result = await LabTestService.updateLabOrder(orderId, updateData, response);
            // booking redcliff and other third party lab schedule booking
            // get order details
            // const checkRedCliff = await LabTestService.checkRedclifforder(orderId, updateData, response);
            // if(checkRedCliff == 1){
             //    const redCliff = await LabTestService.updateThirdPartyLab(orderId, updateData, response);
            // }           
            // if (result[0] === 0) {
            //     return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND,messages.labOrderNotFound );
            // }
            if(status == "success"){
                await LabTestService.removeCart(cartId, req.selectedPatientId);
                return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.bookingConfirmed);
            }else{
                //return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "Payment failed");
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_402_PAYMENT_REQUIRED,messages.paymentFailed,{});
            }
        } catch (error) {
            console.log(error.message)
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        } 

    }

    static async paymentStatusMobile(req, res){
       // console.log(req.body,"==== payment");
        try {
            const {razorpay_payment_id, razorpay_order_id, razorpay_signature } = req.body;           
            let updateData; 
            let response;  
            if(razorpay_payment_id!=''){
               // razorpay callback without a login: the signature is the only proof of payment
               if (!LabTestService.verifyRazorpaySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
                   return CommonHelper.sendError(res, STATUS_CODE.HTTP_402_PAYMENT_REQUIRED, messages.paymentFailed, {});
               }
               const orderDetail = await LabTestService.getOrderDetailsByRazorpayOrder(razorpay_order_id);
               if (!orderDetail) {
                   return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.labOrderNotFound);
               }
               const { id } = orderDetail;
               if (orderDetail.paymentStatus == "paid") {
                   return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.bookingConfirmed);
               }
             //  let orderId = id;
               updateData = {
                "isPaid": true,
                "orderStatus": "confirmed",
                "paymentStatus": "paid"
                }; 
                const result = await LabTestService.updateLabOrder(id, updateData, response);
                if (result[0] === 0) {
                    return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND,messages.labOrderNotFound );
                }
            }     
           
            if(razorpay_payment_id){
               // await LabTestService.removeCart(cartId);
                return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.bookingConfirmed);
            }else{
                return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "Payment failed");
            }
        } catch (error) {
          //  console.log(error.message)
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        } 

    }
    
    static async purchaseLabTest(req, res) {
        try {
            // totalPrice sent by the app is ignored, the amount comes from the order items in the database
            const { cartId, orderId } = req.body;
            const patientId = req.selectedPatientId; // always the logged-in user, never a patientId sent by the app
            const labOrderDetail = await LabOrder.findOne({
                where: { id: orderId, patientId, isDeleted: false },
                attributes: ['uniqueBookingId', 'paymentStatus', 'orderStatus'],
            });
            if(!labOrderDetail){
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.labOrderNotFound);
            }
            const totalPrice = await LabTestService.getPayableTotal(orderId);
            if (totalPrice === null) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.labOrderNotFound);
            }
            if(labOrderDetail.uniqueBookingId != null && labOrderDetail.paymentStatus == "unpaid" && labOrderDetail.orderStatus == "pending"){
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_200_OK,messages.paymentInitiated );
            }
            // already paid (confirmed, Payment Completed, ...) - e.g. a repeated click on a free booking
            if(labOrderDetail.paymentStatus == "paid"){
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_200_OK,messages.orderProcessAlready);
            }
            if(labOrderDetail.uniqueBookingId == null){
                const uniqueBookingId = await LabTestService.generateUniqueBookingId();
                if(totalPrice == 0){ //Means Free
                    const updateData = {
                        "totalPrice": totalPrice,
                        "uniqueBookingId" : uniqueBookingId,
                        "isPaid": true,
                        "orderStatus": "Payment Completed",
                        "paymentStatus": "paid"
                    }
                    const result = await LabTestService.updateLabOrder(orderId, updateData);
                    if (result[0] === 0) {
                        return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND,messages.labOrderNotFound );
                    }
                    await LabTestService.removeCart(cartId, req.selectedPatientId);
                    return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.bookingConfirmed, { uniqueBookingId });
                }else{ // When it's paid
                    const updateData = {
                        "totalPrice": totalPrice,
                        "uniqueBookingId" : uniqueBookingId,
                        "isPaid": false,
                        "orderStatus": "pending",
                        "paymentStatus": "unpaid"
                    }
                    const paymentDetail = await LabTestService.purchaseLabTest(orderId, updateData, totalPrice, patientId, cartId);
                    if(paymentDetail && paymentDetail.status == 'created'){
                        const updateData = {                        
                            "paymentStatus": "Payment Initiated"
                        }
                        await LabTestService.updateLabOrder(orderId, updateData);
                        return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.paymentLinkGenerated, { paymentDetail });
                    }
                    else{
                        throw("Error while generating payment link");
                    }
                }
            }
            if(labOrderDetail && labOrderDetail.uniqueBookingId != null){
                  if(totalPrice > 0){
                     const updateData = {
                        "totalPrice": totalPrice,
                        // keep the Request ID the patient already has
                        "uniqueBookingId" : labOrderDetail.uniqueBookingId,
                        "isPaid": false,
                        "orderStatus": "pending",
                        "paymentStatus": "unpaid"
                    }
                    const paymentDetail = await LabTestService.purchaseLabTest(orderId, updateData, totalPrice, patientId, cartId);
                    if(paymentDetail && paymentDetail.status == 'created'){
                        const updateData = {                        
                            "paymentStatus": "Payment Initiated"
                        }
                        await LabTestService.updateLabOrder(orderId, updateData);
                        return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.paymentLinkGenerated, { paymentDetail });
                    }
                    else{
                        throw("Error while generating payment link");
                    }
                  }
            }
            // no branch matched (e.g. free order with a payment already in progress) - never leave the request hanging
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.orderProcessAlready);
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async purchaseLabTestMobile(req, res) {
        try {
            // totalPrice sent by the app is ignored, the amount comes from the order items in the database
            const { cartId, orderId } = req.body;
            const patientId = req.selectedPatientId; // always the logged-in user, never a patientId sent by the app
            const labOrderDetail = await LabOrder.findOne({
                where: { id: orderId, patientId, isDeleted: false },
                attributes: ['uniqueBookingId', 'paymentStatus', 'orderStatus'],
            });
            if(!labOrderDetail){
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.labOrderNotFound);
            }
            const totalPrice = await LabTestService.getPayableTotal(orderId);
            if (totalPrice === null) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.labOrderNotFound);
            }
            if(labOrderDetail.uniqueBookingId != null && labOrderDetail.paymentStatus == "unpaid" && labOrderDetail.orderStatus == "pending"){
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_200_OK,messages.paymentInitiated );
            }
            // already paid (confirmed, Payment Completed, ...) - e.g. a repeated tap on a free booking
            if(labOrderDetail.paymentStatus == "paid"){
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_200_OK,messages.orderProcessAlready);
            }
            if(labOrderDetail.uniqueBookingId == null){
                const uniqueBookingId = await LabTestService.generateUniqueBookingId();
                if(totalPrice == 0){ //Means Free
                    const updateData = {
                        "totalPrice": totalPrice,
                        "uniqueBookingId" : uniqueBookingId,
                        "isPaid": true,
                        "orderStatus": "confirmed",
                        "paymentStatus": "paid"
                    }
                    const result = await LabTestService.updateLabOrder(orderId, updateData);
                    if (result[0] === 0) {
                        return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND,messages.labOrderNotFound );
                    }
                    await LabTestService.removeCart(cartId, req.selectedPatientId);
                    return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.bookingConfirmed, { uniqueBookingId });
                }else{ // When it's paid
                    const updateData = {
                        "totalPrice": totalPrice,
                        "uniqueBookingId" : uniqueBookingId,
                        "isPaid": false,
                        "orderStatus": "pending",
                        "paymentStatus": "unpaid"
                    }
                    const paymentDetail = await LabTestService.purchaseLabTestMobile(orderId, updateData, totalPrice, patientId, cartId);
                    if(paymentDetail && paymentDetail.status == 'created'){
                        const updateData = {                        
                            "paymentStatus": "Payment Initiated"
                        }
                        await LabTestService.updateLabOrder(orderId, updateData);
                        return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.paymentLinkGenerated, { paymentDetail });
                    }
                    else{
                        throw("Error while generating payment link");
                    }
                }
            }
            // no branch matched (e.g. payment already initiated) - never leave the request hanging
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.orderProcessAlready);
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    static async updateAddress(req, res){
        try {
            const { id, address, pincode, state, city } = req.body;
            if (!address || !pincode || !state || !city) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, 'address, pincode, state and city are required');
            }
            await LabTestService.updateAddress(id, address, pincode, state, city, req.selectedPatientId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "Updated Data successfully");
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        } 
    }

    static async getLabTestAddress(req, res){
        try {
            const address = await LabTestService.getLabTestAddress(req.selectedPatientId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "Data Fetched Successfully", { address });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        } 
    }

     // redcliff aloc number
    static async getRedcliffAloc(req, res){
        try {
            //const address = await LabTestService.getLabTestAddress(req.query.id);
            //let state = address.state;
            //let city = address.city;
            let areaString = req.query.area  
            const redcliff_aloc = await LabTestService.getRedcliffAloc(areaString);          
            // latitudae and langitude
            const derdata = redcliff_aloc.data;   
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "Data Fetched Successfully", { redcliff_aloc });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        } 
    }
    // get slot of the particualr date
    static async getBookingSlot(req, res){
        try {    
            const {aloc,collection_date} = req.body;
            const latLong = await LabTestService.getRedcliffLatLong(aloc);          
            const lat = latLong.data.latitude;
            const long = latLong.data.longitude;
            const slotData = await LabTestService.getRedcliffCollectionSlot(collection_date,lat,long);
            const slots = slotData.data         
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "Data Fetched Successfully", { slots });
        } catch (error) {
            console.log(error.message);
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }
    // Create lab booking
    static async createRedcliffBooking(req, res){
        try {    
            const {order_id} = req.body;
            // only the logged-in patient's own order (patient_id from the app is ignored)
            const slotData = await LabTestService.createBookingRedcliff(order_id,req.selectedPatientId);
            const slots = slotData;         
           // return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, "Data Fetched Successfully", { slots });
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, "Data Fetched Successfully", { slots });
        } catch (error) {
            console.log(error.message);
            //return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }
    // get redcliff report
    static async redCliffReport(req,res){
          try {    
            // payload is patient data, not logged and not echoed back
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, "Data Fetched Successfully");
        } catch (error) {
            console.log(error.message);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

      // get lab test report from redcliff 
    static async getRedcliffReport(req,res){
          try {    
            // payload is patient data, not logged and not echoed back
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, "Data Fetched Successfully");
        } catch (error) {
            console.log(error.message);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    // patient company details with flags (is_sub_city, is_pament_required ...)
    static async getPatientCompanyDetails(req, res){
        try {
            const patientId = req.selectedPatientId;
            const company = await LabTestService.getPatientCompanyDetails(patientId);
            if(!company){
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, "Company not found for this patient");
            }
            const data = {
                ...company,
                is_sub_city: Number(company.is_sub_city) === 1 ? 1 : 0,
                is_pament_required: Number(company.is_pament_required) === 1 ? 1 : 0,
                is_domain_check: Number(company.is_domain_check) === 1 ? 1 : 0,
                has_portal: Number(company.has_portal) === 1 ? 1 : 0,
                active: Number(company.active) === 1 ? 1 : 0,
                enable_email_notification: Number(company.enable_email_notification) === 1 ? 1 : 0,
                api_access: Number(company.api_access) === 1 ? 1 : 0
            };
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, { data });
        } catch (error) {
            console.log(error.message);
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    // sub cities based on lab city id
    static async getSubCitiesByCityId(req, res){
        try {
            const cityId = parseInt(req.params.cityId, 10);
            if(!cityId || cityId < 1){
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, "Valid city_id is required");
            }
            const subCities = await LabTestService.getSubCitiesByCityId(cityId);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, { subCities });
        } catch (error) {
            console.log(error.message);
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }

    // check payment for call
    static async checkCallPaymentStatus(req,res){
        try {    
            const { company_id } = req.query;
            const patient_id = req.selectedPatientId;
            if (!(await LabTestService.isPatientCompany(patient_id, company_id))) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, "Invalid company");
            }
           // console.log(req.body);
           // const checkPatientForCall = await LabTestService.checkPatientForCall(patient_id, company_id);
           const check_pament_is_required = await LabTestService.checkPamentRequired(patient_id, company_id);
            if(check_pament_is_required == 1){
                const data = {
                    "is_paid":1
                }
                return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "Data Fetched Successfully", { data });
            }else{
                const data = {
                    "is_paid":0
                }
                 return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "Data Fetched Successfully", { data });
            }         
        } catch (error) {
            console.log(error.message);
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }

    }
    // post payment for call 
    static async postPaymentCall(req,res){
         try {    
            const { company_id, total_price, call_type, call_date, call_time } = req.body;
            const patient_id = req.selectedPatientId; // always the logged-in user
            if (!(await LabTestService.isPatientCompany(patient_id, company_id))) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, "Invalid company");
            }
           // console.log("body", req.body)
            const checkPatientForCall = await LabTestService.postPayemntPatientForCall(patient_id, company_id,call_type,total_price, call_date, call_time);
        
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "Data has been submitted", { checkPatientForCall });
        } catch (error) {
            if (error.statusCode) {
                return CommonHelper.sendError(res, error.statusCode, error.message);
            }
            console.log(error.message);
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }
    // call payment status
    static async paymentStatusCallCheck( req, res){
        //console.log(req.body,"==== payment");
        try {
            const {orderId, status, response } = req.body;
            // only the logged-in patient's own call payment
            const callPayment = await LabTestService.getOwnedCallPayment(orderId, req.selectedPatientId);
            if (!callPayment) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, "Payment not found");
            }
            if (status != "success" && status != "failed") {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.paymentFailed);
            }
            if (status == "success") {
                // the razorpay signature must match the razorpay order created for this call payment
                const payment = response && typeof response === 'object' ? response : {};
                const verified = !!callPayment.razorpay_order_id
                    && callPayment.razorpay_order_id === payment.razorpay_order_id
                    && LabTestService.verifyRazorpaySignature(payment.razorpay_order_id, payment.razorpay_payment_id, payment.razorpay_signature);
                if (!verified) {
                    return CommonHelper.sendError(res, STATUS_CODE.HTTP_402_PAYMENT_REQUIRED, messages.paymentFailed, {});
                }
            } else if (callPayment.payment_status == 'Paid') {
                // a failed attempt must not undo a completed payment
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_402_PAYMENT_REQUIRED, messages.paymentFailed, {});
            }
            let updateData;
            //const orderId = response.order_id;
            if(status == "failed"){
                updateData = {
                    "order_status": 'Cancelled',
                    "payment_status": 'Failed',
                   
                }
            }
            if(status == "success"){
                updateData = {
                    "order_status": "Completed",
                    "payment_status": 'Paid'
                  
                }
            }      
            const result = await LabTestService.updateCallForPaymentStatus(orderId, updateData, response);
            // booking redcliff and other third party lab schedule booking
            // get order details
            // const checkRedCliff = await LabTestService.checkRedclifforder(orderId, updateData, response);
            // if(checkRedCliff == 1){
             //    const redCliff = await LabTestService.updateThirdPartyLab(orderId, updateData, response);
            // }           
            // if (result[0] === 0) {
            //     return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND,messages.labOrderNotFound );
            // }
            if(status == "success"){
                //await LabTestService.removeCart(cartId);
                return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.bookingConfirmed,{updateData});
            }else{
                return CommonHelper.sendError(res,  STATUS_CODE.HTTP_402_PAYMENT_REQUIRED,messages.paymentFailed,{});
            }
        } catch (error) {
            console.log(error.message)
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        } 

    }
    // coupon verify
    static async verifyCallCoupan(req, res){
         try {
            const { coupon_code } = req.body;
            const patient_id = req.selectedPatientId; // only the logged-in patient's coupons
            const result = await LabTestService.checkCouponCode(patient_id,coupon_code);
            
            if(result){
                //await LabTestService.removeCart(cartId);
                return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.coupon_verified,{result});
            }else{
                
                
                return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, "No coupon found",{result});
            }
        } catch (error) {
            if (error.statusCode) {
                return CommonHelper.sendError(res, error.statusCode, error.message);
            }
            console.log(error.message)
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        } 
    }
    // get lab item with code 
     static async labtestNotification(req, res){
        try {
            let { status } = req.body;
            const { orderId } = req.body;
            // limit notifications per patient
            const now = Date.now();
            const attempt = labNotifyAttempts.get(req.selectedPatientId);
            if (attempt && attempt.resetAt > now) {
                if (attempt.count >= LAB_NOTIFY_MAX) {
                    return CommonHelper.sendErrorUnencrypt(res, 429, 'Too many requests, please try again later');
                }
                attempt.count += 1;
            } else {
                labNotifyAttempts.set(req.selectedPatientId, { count: 1, resetAt: now + LAB_NOTIFY_WINDOW_MS });
            }
            if (orderId !== undefined && orderId !== null && orderId !== '') {
                // status of the patient's own order, never the status sent by the app
                const order = await LabOrder.findOne({ where: { id: orderId, patientId: req.selectedPatientId } });
                if (!order) {
                    return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_404_NOT_FOUND, 'Order not found');
                }
                status = order.orderStatus;
            } else if (!LAB_NOTIFY_STATUSES.includes(status)) {
                return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_400_BAD_REQUEST, 'Invalid status');
            }
            // always the logged-in patient, never a patient_id sent by the app
            const result = await LabTestService.sentCareNavigatorNotification(req.selectedPatientId,status);
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, "No coupon found",{result});
        } catch (error) {
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
     }
    // reschedule lab
    static async labReschedule(req, res){
        const { orderId, bookingDate, bookingTime } = req.body;
        try {
            // care navigator only (patients reschedule through PUT /order/reschedule), and only
            // for orders of patients in the care navigator's companies
            if (req.user.role !== 'careNavigator') {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, 'Only a care navigator can reschedule an approved lab test');
            }
            if (!orderId || !bookingDate || !bookingTime) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, 'orderId, bookingDate and bookingTime are required');
            }
            const access = await LabTestService.getCareNavigatorOrderAccess(req.selectedPatientId, orderId);
            if (access === 'not_found') {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.labOrderNotFound);
            }
            if (access === 'forbidden') {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, 'This lab order is not assigned to you');
            }
            const updateData = {
                "bookingDate": bookingDate,
                "bookingTime": bookingTime,
                "orderStatus": "Reschedule",
               
            }
            const result = await LabTestService.updateLabOrder(orderId, updateData);
            if (result[0] === 0) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND,messages.labOrderNotFound );
            }
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.labOrderUpdated, { result });
        } catch (error) {
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError, error.message);
        }
    }
    

}

module.exports = labTestController;
