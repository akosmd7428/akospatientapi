const { Op } = require('sequelize');
const PatientService = require('../services/patientService');
const VitalMonitoringService = require('../services/vitalMonitoringService');
const CommonHelper = require('../helpers/commonHelper');
const { messages } = require('../config/language');
const { STATUS_CODE } = require('../config/constant');
const CallEvents = require('../socket/callEvents');
const { signOhcCallToken, OHC_CALL_TOKEN_TTL_SECONDS } = require('../socket/ohcCallToken');
const {
    companyPatientListSchema,
    ohcCreatePatientSchema,
    ohcCallTalkToDoctorSchema,
    ohcDeclineFromPatientSchema,
    ohcCompanyPatientSchema,
    ohcChatUploadSchema,
    ohcSyncOpdSchema,
    ohcGetOpdSyncSchema,
} = require('../validation/patientValidation');
const DataService = require('../services/dataService');
const AppointmentController = require('./appointmentController');
const AppointmentService = require('../services/appointmentService');
const ConnectAccessService = require('../services/connectAccessService');
const ChatService = require('../services/chatService');
const { emailHelperSMTP } = require('../helpers/emailHelperSMTP');
const EmailTemplates = require('../helpers/emailTemplates');
const { PATIENT_FRONTEND_URL } = require('../config/secret');
const WorksmanCompanyList = require('../models/worksmanCompanyList');
const OhcOpdSync = require('../models/ohcOpdSync');
const Patient = require('../models/patientModel');

const isOhcCompany = async (companyId) => {
    const company = await WorksmanCompanyList.findOne({
        where: { id: Number(companyId), isOhcEnabled: true },
        attributes: ['id'],
    });
    return !!company;
};

const isOhcPatient = async (patientId) => {
    const companies = await WorksmanCompanyList.findAll({
        where: { isOhcEnabled: true },
        attributes: ['id'],
    });
    for (const company of companies) {
        if (await PatientService.isCompanyPatient(company.id, patientId)) return true;
    }
    return false;
};

const syncCompanyDenied = (res) =>
    CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_403_FORBIDDEN, 'Company is not enabled for OHC access');

// validate { company_id, patient_id, ... } and check the company is OHC-enabled and the patient belongs to it;
// sends the 400 / 403 / 404 and returns null when it does not
const validateCompanyPatient = async (schema, input, req, res) => {
    const value = validateInput(schema, input, res);
    if (!value) return null;
    if (!await isOhcCompany(value.company_id)) {
        syncCompanyDenied(res);
        return null;
    }
    if (!await PatientService.isCompanyPatient(value.company_id, value.patient_id)) {
        CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.ohcPatientNotInCompany);
        return null;
    }
    return value;
};
const {
    vitalPatientSchema,
    vitalPatientDeviceSchema,
    vitalDetailMonitoringSchema,
    postVitalMonitoringSchema,
    postDeviceCommentSchema,
} = require('../validation/vitalMonitoringValidation');

// validate the query or body, sends the 400 and returns null when it is invalid
const validateInput = (schema, input, res) => {
    const { error, value } = schema.validate(input, { abortEarly: false });
    if (error) {
        res.status(STATUS_CODE.HTTP_400_BAD_REQUEST).json({ success: false, errors: error.details.map(detail => detail.message) });
        return null;
    }
    return value;
};

class OhcSyncController {
    // patient lookup of a company for the ohc backend: id, name and email, search by patient name or email
    static async getCompanyPatients(req, res) {
        try {
            const { error, value } = companyPatientListSchema.validate(req.query, { abortEarly: false });
            if (error) {
                return res.status(STATUS_CODE.HTTP_400_BAD_REQUEST).json({ success: false, errors: error.details.map(detail => detail.message) });
            }
            const { companyId, search } = value;
            if (!await isOhcCompany(companyId)) return syncCompanyDenied(res);
            const patients = await PatientService.getCompanyPatients(companyId, search);

            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.companyPatientsFetched, { patients });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // create or update a patient of a company: if the email already exists, update the patient's info; otherwise create a new patient
    static async createPatient(req, res) {
        try {
            const value = validateInput(ohcCreatePatientSchema, req.body, res);
            if (!value) return;
            if (!await isOhcCompany(value.company_id)) return syncCompanyDenied(res);

            const existing = await Patient.findOne({ where: { email: value.email_id }, attributes: ['id'] });
            if (existing) {
                const result = await PatientService.updateOhcPatient(existing.id, {
                    company_id: value.company_id,
                    phone: value.phone || null,
                    date_of_birth: value.date_of_birth,
                    gender: value.gender,
                    first_name: value.first_name,
                    last_name: value.last_name,
                });
                return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.ohcPatientUpdated, { patient: result.patient });
            }

            const result = await PatientService.createOhcPatient({
                company_id: value.company_id,
                email: value.email_id,
                phone: value.phone || null,
                date_of_birth: value.date_of_birth,
                gender: value.gender,
                first_name: value.first_name,
                last_name: value.last_name,
            });
            if (result.error === 'company_not_found') {
                return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.ohcCompanyNotFound);
            }

            const patientName = [value.first_name, value.last_name].filter(Boolean).join(' ');
            const { subject, html } = EmailTemplates.welcomeOhcPatient({
                name: patientName,
                email: value.email_id,
                tempPassword: result.tempPassword,
                loginLink: PATIENT_FRONTEND_URL || null,
            });
            emailHelperSMTP(result.patient.id, value.email_id, subject, html).catch(err => console.error('Welcome email failed:', err));

            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_201_CREATED, messages.ohcPatientCreated, { patient: result.patient });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // active vital monitoring devices with their input fields, same data as /vital-monitoring/get-device
    static async getDevice(req, res) {
        try {
            const deviceDetails = await VitalMonitoringService.getDeviceDetails();
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.vitalDeviceFetched, { deviceDetails });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // latest reading of every device of the patient
    static async getDeviceMonitoring(req, res) {
        try {
            const value = validateInput(vitalPatientSchema, req.query, res);
            if (!value) return;
            if (!await isOhcPatient(value.patient_id)) return syncCompanyDenied(res);
            const monitoryDetails = await VitalMonitoringService.getDeviceMonitoring(value.patient_id);
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.vitalDeviceFetched, { monitoryDetails });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // save the device readings of the patient, sends the same notifications as the patient api
    static async postVitalMonitoring(req, res) {
        try {
            const value = validateInput(postVitalMonitoringSchema, req.body, res);
            if (!value) return;
            if (!await isOhcPatient(value.patient_id)) return syncCompanyDenied(res);
            const { patient_id, deviceDetails } = value;
            // only the reading columns are taken from the request
            const flattenedFields = deviceDetails.flatMap(device =>
                device.fields.map(field => ({
                    param_key_name: field.param_key_name,
                    param_key_id: field.param_key_id ?? null,
                    param_value: field.param_value,
                    is_manual: field.is_manual ?? 1,
                    status: 1,
                    device_id: device.id,
                    patient_id,
                }))
            );
            const monitoryDetails = await VitalMonitoringService.createDeviceMonitoring(flattenedFields, patient_id);
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.vitalDeviceFetched, { monitoryDetails });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // readings of one device of the patient grouped by date, optional date range
    static async getDetailMonitoring(req, res) {
        try {
            const value = validateInput(vitalDetailMonitoringSchema, req.query, res);
            if (!value) return;
            if (!await isOhcPatient(value.patient_id)) return syncCompanyDenied(res);
            const { patient_id, device_id, from_date = '', to_date = '' } = value;
            const monitoringData = await VitalMonitoringService.getVitalMonitoringDetails(patient_id, device_id, from_date, to_date);
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.vitalDeviceFetched, { monitoringData });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // latest comment on a device of the patient
    static async viewDeviceComment(req, res) {
        try {
            const value = validateInput(vitalPatientDeviceSchema, req.query, res);
            if (!value) return;
            if (!await isOhcPatient(value.patient_id)) return syncCompanyDenied(res);
            const deviceComments = await VitalMonitoringService.getDeviceComment(value.patient_id, value.device_id);
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.vitalDeviceFetched, { deviceComments });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // add a comment on a device of the patient
    static async postDeviceComment(req, res) {
        try {
            const value = validateInput(postDeviceCommentSchema, req.body, res);
            if (!value) return;
            if (!await isOhcPatient(value.patient_id)) return syncCompanyDenied(res);
            const { patient_id, device_id, comment, created_by, user_type } = value;
            const deviceComments = await VitalMonitoringService.postDeviceComment({ patient_id, device_id, comment, created_by, user_type, status: 1 });
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.vitalDeviceFetched, { deviceComments });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // same data as /appointment/talkToDoctor, for a patient of the company; 404 when no doctor is available
    static async talkToDoctor(req, res) {
        try {
            const value = await validateCompanyPatient(ohcCompanyPatientSchema, req.query, req, res);
            if (!value) return;
            const response = await AppointmentController.buildTalkToDoctorResponse(value.patient_id);
            if (!response) {
                return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_404_NOT_FOUND, AppointmentController.NO_DOCTOR_MESSAGE);
            }
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, { response });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // one time connect-api code for the patient (x-connect-code + x-patient-id), same as /connect-access/generate-code
    static async connectCode(req, res) {
        try {
            const value = await validateCompanyPatient(ohcCompanyPatientSchema, req.body, req, res);
            if (!value) return;
            const { code, expiresIn } = await ConnectAccessService.generateCode(value.patient_id);
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.connect_code_generated, { code, expires_in: expiresIn });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // connect-api access token (X-AUTH-TOKEN) for the patient, same as /appointment/connect-token
    static async connectToken(req, res) {
        try {
            const value = await validateCompanyPatient(ohcCompanyPatientSchema, req.body, req, res);
            if (!value) return;
            const accessToken = await AppointmentService.getConnectToken(value.patient_id);
            if (!accessToken) {
                // newapi failed or the patient has no uuid
                return CommonHelper.sendErrorUnencrypt(res, 502, 'Unable to get call token');
            }
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, { access_token: accessToken });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // socket token for the ohc portal: joins the socket as this patient, call events only (socket/ohcCallToken.js)
    static async socketToken(req, res) {
        try {
            const value = await validateCompanyPatient(ohcCompanyPatientSchema, req.body, req, res);
            if (!value) return;
            const socketToken = signOhcCallToken(value.patient_id);
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, { socket_token: socketToken, expires_in: OHC_CALL_TOKEN_TTL_SECONDS });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // chat file of a talk to doctor call made from the ohc portal: stored like the patient app's /data/upload (type chat),
    // the returned fileUrl is then sent as a messageType 2 chat message on the socket
    static async chatUpload(req, res) {
        try {
            const value = await validateCompanyPatient(ohcChatUploadSchema, req.body, req, res);
            if (!value) return;
            const fileUrl = await DataService.uploadFile(value.file, 'chat', 'patient');
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.fileUploaded, { fileUrl });
        } catch (error) {
            if (error.isValidation) {
                return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_400_BAD_REQUEST, error.message);
            }
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // doctor who accepted the patient's call (what the socket event acceptedCallRecordFront carries), null while waiting
    static async callStatus(req, res) {
        try {
            const value = await validateCompanyPatient(ohcCompanyPatientSchema, req.query, req, res);
            if (!value) return;
            const callDetails = await ChatService.getCallDetailsForPatientAccept(value.patient_id);
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.dataFetched, { callDetails: callDetails || null });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // socket incomingCallTalkToDoctor for an ohc patient: rings the doctors available for the patient
    static async incomingCallTalkToDoctor(req, res) {
        try {
            const value = await validateCompanyPatient(ohcCallTalkToDoctorSchema, req.body, req, res);
            if (!value) return;
            const { patient_id, call_id } = value;
            const doctorsNotified = await CallEvents.incomingCallTalkToDoctor(CallEvents.getIO(), patient_id, call_id);
            if (doctorsNotified === null) {
                return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.ohcCallNotFound);
            }
            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.ohcCallRequested, { doctorsNotified });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    // socket declinefromPatient for an ohc patient: closes the patient's waiting room rows and tells the doctors
    static async declinefromPatient(req, res) {
        try {
            const value = await validateCompanyPatient(ohcDeclineFromPatientSchema, req.body, req, res);
            if (!value) return;
            const { patient_id, doctor_id, connect_doc_id } = value;
            const data = await CallEvents.declinefromPatient(CallEvents.getIO(), patient_id, doctor_id, connect_doc_id);
            return CommonHelper.sendSuccessUnencrypt(res, data, STATUS_CODE.HTTP_200_OK, messages.ohcCallDeclined);
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }
    static async getOpdSync(req, res) {
        try {
            const value = validateInput(ohcGetOpdSyncSchema, req.query, res);
            if (!value) return;
            if (!await isOhcCompany(value.company_id)) return syncCompanyDenied(res);

            const where = { companyId: value.company_id, isDeleted: false };
            if (value.patient_id) where.patientId = value.patient_id;
            if (value.from_date || value.to_date) {
                where.createdAt = {};
                if (value.from_date) where.createdAt[Op.gte] = new Date(value.from_date);
                if (value.to_date) {
                    const toEnd = new Date(value.to_date);
                    toEnd.setHours(23, 59, 59, 999);
                    where.createdAt[Op.lte] = toEnd;
                }
            }

            const offset = (value.page - 1) * value.limit;
            const { count, rows } = await OhcOpdSync.findAndCountAll({
                where,
                order: [['createdAt', 'DESC']],
                limit: value.limit,
                offset,
            });

            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, 'OPD sync data fetched successfully', {
                records: rows,
                pagination: { total: count, page: value.page, limit: value.limit, totalPages: Math.ceil(count / value.limit) },
            });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    static async syncOpd(req, res) {
        try {
            const value = validateInput(ohcSyncOpdSchema, req.body, res);
            if (!value) return;
            if (!await isOhcCompany(value.company_id)) return syncCompanyDenied(res);

            let patientId = null;

            const existing = await Patient.findOne({ where: { email: value.email_id }, attributes: ['id'] });
            if (existing) {
                patientId = existing.id;
            } else {
                const result = await PatientService.createOhcPatient({
                    company_id: value.company_id,
                    email: value.email_id,
                    phone: value.phone || null,
                    date_of_birth: value.date_of_birth,
                    gender: value.gender,
                    first_name: value.first_name,
                    last_name: value.last_name,
                });
                if (result.error === 'company_not_found') {
                    return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.ohcCompanyNotFound);
                }
                if (result.error === 'email_exists') {
                    patientId = result.patientId;
                } else {
                    patientId = result.patient && result.patient.id;
                }
            }

            if (!patientId) {
                return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_400_BAD_REQUEST, 'Unable to resolve patient');
            }

            const syncRecord = await OhcOpdSync.create({
                patientId,
                companyId: value.company_id,
                opdInfo: value.opdInfo || null,
                opdInfoDetails: value.opdInfoDetails || null,
                doctorOpd: value.doctorOpd || null,
                doctorOpdDetails: value.doctorOpdDetails || null,
                consumptionRegister: value.consumptionRegister || null,
            });

            return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_201_CREATED, 'OPD data synced successfully', { syncId: syncRecord.id, patientId });
        } catch (error) {
            console.error(error);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }
}

module.exports = OhcSyncController;
