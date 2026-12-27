const AuthService = require('../services/authService');
const Patient = require('../models/patientModel');
const ConnectedCompaniesPatient = require('../models/connectedCompaniesPatient');
const SsoLoginCode = require('../models/ssoLoginCode');
const SsoDeeplinkCode = require('../models/ssoDeeplinkCode');
const { messages } = require('../config/language');
const { STATUS_CODE, SSO_REDIRECT_PAGES, SSO_DEFAULT_REDIRECT_PATH, SSO_DEEPLINK_PAGES, SSO_DEEPLINK_HISTORY_PAGES } = require('../config/constant');
const CommonHelper = require('../helpers/commonHelper');
const { laravelDecrypt } = require('../helpers/laravelCrypt');
const PatientService = require('../services/patientService');
const CarePlanService = require('../services/carePlanService');
const { logError } = require('../helpers/logErrorHelper');
const { redact } = require('../helpers/redact');
const { encryptData, decryptData } = require('../config/encryption');
const DoctorService = require('../services/doctorService');
const crypto = require('crypto');
const { JWT_SECRET, PATIENT_FRONTEND_URL, APP_ATTEST_ENABLED } = require('../config/secret');
const { emailHelperSMTP } = require('../helpers/emailHelperSMTP');
const EmailTemplates = require('../helpers/emailTemplates');
const jwt = require('jsonwebtoken');
const { getBearerToken } = require('../middleware/authorize');
const DeviceAttestation = require('../models/deviceAttestation');

// how long a generated sso login code can be used
const SSO_CODE_EXPIRY_SECONDS = 300;
// a deeplink login url works once and only for these few minutes
const SSO_DEEPLINK_EXPIRY_SECONDS = 300;
// purpose claim of the email verification link token, it is never a login token
const EMAIL_VERIFY_PURPOSE = 'email_verification';
// sso codes created by a care navigator (codeHash -> care navigator id), the login token then carries the act claim
// so the navigator cannot change the patient's password. in memory because sso_login_codes has no creator column
const ssoCodeActors = new Map();

class AuthController {
  // log the error with a redacted body, the response never carries the internal message
  static logAuthError(error, req) {
    const lineNumber = error && error.stack ? error.stack.split('\n')[1] : 'Unknown';
    logError(null, error ? error.message : 'Unknown error', req.path, 'authController', lineNumber, JSON.stringify(redact(req.body)), null);
  }

  // kept from main, route is restricted to server callers with the sync api key
  static async register(req, res, next) {
    try {
      const { first_name, last_name, email, password } = req.body;
      const patient = await AuthService.register({ first_name, last_name, email, password });
      return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_201_CREATED, messages.registrationSuccess, { patient: AuthService.safeUser(patient) });
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.serverError);
    }
  }

  // kept from main (debug helper), route is restricted to server callers with the sync api key
  static async encryptDataSample(req, res, next) {
    try {
      //let EntData = encryptData(`{ "email": "nikhils@gmail.com","password": "Nikhil@akos"}`);
     // let data = `{ "email": "nikhils@gmail.com","password": "Nikhil@akos"}`;
      let data = req.body;
     // let EntData = encryptData(data);
     let EntData = data;
      return CommonHelper.sendEncryptData(res, true, STATUS_CODE.HTTP_201_CREATED, messages.registrationSuccess, { EntData });
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.serverError);
    }
  }

  // kept from main (debug helper), route is restricted to server callers with the sync api key
  static async decryptDataSample(req, res, next) {
    try {
      const { encryptedData,IV,authTag } = req.body;
      let result = decryptData(encryptedData,IV,authTag);
      result = JSON.parse(result);
      let msgg = 'Decrypt success';
      return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, msgg, { result });
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_400_BAD_REQUEST, 'Decrypt failed');
    }
  }

  // kept from main (debug helper), route is restricted to server callers with the sync api key
  static async getQueryStr(req, res, next) {
    try {
      const { encryptedData,IV,authTag } = req.body;
      let result = decryptData(encryptedData,IV,authTag);
      result = JSON.parse(result);
      let msgg = 'Decrypt success';
      return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, msgg, { result });
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_400_BAD_REQUEST, 'Decrypt failed');
    }
  }

  // kept from main, route is restricted to server callers with the sync api key
  // note: as on main this creates the company/patient but then fails, email/password/companyDetails are never defined here
  static async ssologin(req, res, next) {
    try {
      const {origin_company,origin_company_address,company_name,employee_name,employee_email,employee_mobile,company_address} = req.body;
      const uuid = CommonHelper.generateUuidV4();
      if(origin_company){
        //check company and create the company
        const originalCompanyDetails = await PatientService.createOrCheckEmployee(origin_company, origin_company_address,0);
        if(originalCompanyDetails>0){
          const parent_id =  originalCompanyDetails;
          const companyDetails = await PatientService.createOrCheckEmployee(company_name,company_address,parent_id);
         // create emplyoyee
         const company_id = companyDetails;
         const patientDEtails = await PatientService.createOrCheckPatient(employee_name,employee_email,employee_mobile,company_id,uuid);
        }else{
          const parent_id = 0;
          const companyDetails = await PatientService.createOrCheckEmployee(company_name,company_address,parent_id);
          const company_id = companyDetails;
          const patientDEtails = await PatientService.createOrCheckPatient(employee_name,employee_email,employee_mobile,company_id,uuid);
        }
        console.log(companyDetails);
      }
      const getRole = req.header("role") || null;
      let userDetails;
      //Login as Patient after first time
      let { token, user, role } = await AuthService.login({ email, password, getRole });


      if(getRole){
        if(getRole == "patient"){
          if(role == 1){
            userDetails = await PatientService.getPatientDetailsByEmail(email, user);
            if (userDetails.length === 0) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, "No patient found with the provided email.");
            }
            userDetails.role = "patient";
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.loginSuccess, { token, userDetails });
          }
        }
      }
      throw new Error("No user found");
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.serverError);
    }
  }

  static async getAttestationStatus(req, patientId) {
    if (APP_ATTEST_ENABLED !== 'true') return {};
    if ((req.header('x-platform') || '').toLowerCase() !== 'ios') return {};
    const count = await DeviceAttestation.count({ where: { patientId, revokedAt: null } });
    return { attestation_required: count === 0 };
  }

  static async login(req, res, next) {
    try {
      const { email, password } = req.body;
      const getRole = req.header("role") || null;
      let userDetails;
      //Login as Patient after first time
      let { token, user, role } = await AuthService.login({ email, password, getRole });


      if(getRole){
        if(getRole == "patient"){
          if(role == 1){
            userDetails = await PatientService.getPatientDetailsByEmail(email, user);
            if (userDetails.length === 0) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, "No patient found with the provided email.");
            }
            userDetails.role = "patient";
            const attestStatus = await AuthController.getAttestationStatus(req, user.id);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.loginSuccess, { token, userDetails, ...attestStatus });
          }
        }
        if(getRole == "careNavigator"){
          if(role == 2){
            // never send the password hash back
            userDetails = AuthService.safeUser(user);
            userDetails.role = "careNavigator";
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.loginSuccess, { token, userDetails });       
          }    
        }
        if(getRole == "hr"){
           if(role == 3){
             userDetails = AuthService.safeUser(user);
             userDetails.role = "hr";
             return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.loginSuccess, { token, userDetails });       
           }    
         }
      }
      throw new Error(AuthService.INVALID_LOGIN);
    } catch (error) {
      if (error.message === AuthService.INVALID_LOGIN) {
        res.set('WWW-Authenticate', 'Bearer');
        return CommonHelper.sendError(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, AuthService.INVALID_LOGIN);
      }
      AuthController.logAuthError(error, req);
      return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
    }
  }

  // validate the credentials of an api client: client_secret, api_access and the ip whitelist
  // the stored client_secret is encrypted by the Laravel admin (Crypt::encryptString), it is decrypted with APP_KEY_LARAVEL first
  static validateSsoClient(company, client_secret, clientIp) {
    const storedSecret = company.client_secret ? laravelDecrypt(company.client_secret) : null;
    if (storedSecret === null || !CommonHelper.secureCompare(client_secret, storedSecret)) {
      return { valid: false, statusCode: STATUS_CODE.HTTP_401_UNAUTHORIZED, message: messages.sso_invalid_client_secret };
    }
    if (Number(company.api_access) !== 1) {
      return { valid: false, statusCode: STATUS_CODE.HTTP_403_FORBIDDEN, message: messages.sso_api_access_denied };
    }
    if (Number(company.api_ip_restriction) === 1 && !CommonHelper.isIpWhitelisted(clientIp, company.api_ip_whitelist)) {
      return { valid: false, statusCode: STATUS_CODE.HTTP_403_FORBIDDEN, message: messages.sso_ip_not_whitelisted };
    }
    return { valid: true };
  }

  // validate the api client and find the patient, the patient is created when it does not exist yet
  // the credentials are checked on the parent company when parent_client_id is sent, the patient then belongs to
  // the parent itself (client_id = parent_client_id) or a child company of the parent (created when it does not exist yet)
  static async resolveSsoPatient(req) {
    const { parent_client_id, client_id, client_secret, company_name, email, mobile } = req.body;
    const first_name = req.body.firstname || req.body.first_name;
    const last_name = req.body.last_name || req.body.lastname || req.body['last-name'] || '';
    const clientIp = CommonHelper.getClientIp(req);
    let company;

    if (parent_client_id) {
      // credentials belong to the parent company
      const parentCompanyDetails = await PatientService.getCompanyDetails(parent_client_id);
      if (!parentCompanyDetails[0]) {
        return { error: { statusCode: STATUS_CODE.HTTP_401_UNAUTHORIZED, message: messages.sso_invalid_parent_client } };
      }
      const parentCompany = parentCompanyDetails[0];
      const parentCheck = AuthController.validateSsoClient(parentCompany, client_secret, clientIp);
      if (!parentCheck.valid) {
        return { error: parentCheck };
      }
      // client id equal to the parent: the user belongs to the parent itself, otherwise to a child company of the parent,
      // which is created (with company_name) when it does not exist yet
      if (client_id && String(client_id) === String(parent_client_id)) {
        company = parentCompany;
      } else {
        const child = await PatientService.findOrCreateChildCompany(parentCompany.id, client_id, company_name);
        if (child.error === 'client_not_under_parent') {
          return { error: { statusCode: STATUS_CODE.HTTP_403_FORBIDDEN, message: messages.sso_client_not_under_parent } };
        }
        if (child.error === 'company_name_required') {
          return { error: { statusCode: STATUS_CODE.HTTP_400_BAD_REQUEST, message: messages.sso_company_name_required } };
        }
        company = child.company;
      }
    } else {
      // credentials belong to the company itself
      const companyDetails = await PatientService.getCompanyDetails(client_id);
      if (!companyDetails[0]) {

        console.log("ddh",companyDetails[0]);
        return { error: { statusCode: STATUS_CODE.HTTP_401_UNAUTHORIZED, message: messages.sso_invalid_client } };
      }
      company = companyDetails[0];
      const clientCheck = AuthController.validateSsoClient(company, client_secret, clientIp);
      if (!clientCheck.valid) {
        return { error: clientCheck };
      }
    }

    const company_id = company.id;
    let patient = await Patient.findOne({ where: { email } });

    if (patient) {
      // an existing account may only be logged in by the client it belongs to
      const connectedUser = await ConnectedCompaniesPatient.findOne({ where: { patientEmail : email, companyId : company_id } });
      if (!connectedUser && Number(patient.companyId) !== Number(company_id)) {
        return { error: { statusCode: STATUS_CODE.HTTP_403_FORBIDDEN, message: messages.sso_user_other_client } };
      }
    }

    if (!patient) {
      const uuid = CommonHelper.generateUuidV4();
      // the client owns the authentication, there is no password to log in with so a random one is stored
      const hash_password = crypto.createHash('md5').update(CommonHelper.generateUuidV4()).digest('hex');
      // const createdPatientId = await PatientService.createSsoPatient(first_name, last_name, email, mobile || '', company_id, uuid, hash_password);
      // the patient's isProfileCompleted is 1 when the company has is_profile_complete_required = 1
      // const isProfileCompleted = Number(company.is_profile_complete_required) === 1 ? 1 : 0;
      // a patient added by /sso-client-login always has isProfileCompleted = 1
      const isProfileCompleted = 1;
      const createdPatientId = await PatientService.createSsoPatient(first_name, last_name, email, mobile || '', company_id, uuid, hash_password, isProfileCompleted);

      if (!createdPatientId) {
        return { error: { statusCode: STATUS_CODE.HTTP_400_BAD_REQUEST, message: "Unable to create the user." } };
      }
      // assign the company doctors to the new patient
      const doctors = await DoctorService.getDoctorsByEmployer(company_id, '');
      if (doctors && doctors.length > 0) {
        await Promise.all(
          doctors.map(doctor => PatientService.assignedDoctorToPatient(doctor.id, createdPatientId))
        );
      }
      patient = await Patient.findOne({ where: { email } });
    }

    if (!patient) {
      return { error: { statusCode: STATUS_CODE.HTTP_404_NOT_FOUND, message: "No patient found with the provided email." } };
    }

    // company has is_profile_complete_required = 1: an existing patient logging in again is also set to isProfileCompleted = 1
    const companyProfileCompleted = Number(company.is_profile_complete_required) === 1 ? 1 : 0;
    if (companyProfileCompleted === 1 && Number(patient.isProfileCompleted) !== 1) {
      await patient.update({ isProfileCompleted: 1 });
    }

    // the client's member_id is kept on the patient (new or existing), /sso-deeplink finds the member by it
    if (req.body.member_id) {
      await PatientService.setPatientMemberId(patient.id, req.body.member_id);
    }

    // dependants are created as family members of the patient, a failure here is logged and does not stop the login
    if (Array.isArray(req.body.dependants) && req.body.dependants.length > 0) {
      try {
        // await PatientService.createSsoDependants(patient, req.body.dependants, company.id);
        await PatientService.createSsoDependants(patient, req.body.dependants, company.id, companyProfileCompleted);
      } catch (error) {
        AuthController.logAuthError(error, req);
      }
    }

    return { patient, company };
  }

  // create the login token and the patient details returned by the sso apis
  static async ssoLoginResponse(res, patient, additionalData = {}, extraClaims = {}) {
    const { token } = await AuthService.patientLogin(patient, extraClaims);
    const userDetails = await PatientService.getPatientDetailsByEmail(patient.email, patient);
    if (userDetails.length === 0) {
      return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_404_NOT_FOUND, "No patient found with the provided email.");
    }
    userDetails.role = "patient";

    return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.loginSuccess, { token, userDetails, ...additionalData });
  }

  // frontend url for the sso "redirect_page" ("lab booking", "talk to doctor"), the dashboard when it is not sent,
  // null for an unknown page; case, extra spaces, "_" and "-" are ignored so "Lab_Booking" works too
  static getSsoRedirectUrl(redirectPage) {
    const baseUrl = String(PATIENT_FRONTEND_URL || '').replace(/\/+$/, '');
    if (!redirectPage || !String(redirectPage).trim()) {
      return `${baseUrl}${SSO_DEFAULT_REDIRECT_PATH}`;
    }
    const page = String(redirectPage).toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const path = SSO_REDIRECT_PAGES[page];
    return path ? `${baseUrl}${path}` : null;
  }

  // sso login for an api client, the login token is returned directly with the frontend url to open
  static async ssoClientLogin(req, res, next) {
    try {
      const redirect_url = AuthController.getSsoRedirectUrl(req.body.redirect_page);
      if (redirect_url === null) {
        const allowedPages = Object.keys(SSO_REDIRECT_PAGES).join(', ');
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_400_BAD_REQUEST, `Invalid redirect_page, allowed values: ${allowedPages}`);
      }

      const { patient, error } = await AuthController.resolveSsoPatient(req);
      if (error) {
        return CommonHelper.sendErrorUnencrypt(res, error.statusCode, error.message);
      }
      return await AuthController.ssoLoginResponse(res, patient, { redirect_url });
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
    }
  }

  // frontend url for the sso deeplink (client_talk_to_doctor, client_lab_test, ...), the dashboard when no deeplink
  // is sent, null for an unknown deeplink
  static getSsoDeeplinkUrl(deeplink) {
    const baseUrl = String(PATIENT_FRONTEND_URL || '').replace(/\/+$/, '');
    const path = AuthController.getSsoDeeplinkPath(deeplink);
    return path ? `${baseUrl}${path}` : null;
  }

  // frontend path for the sso deeplink, the dashboard when no deeplink is sent, null for an unknown deeplink
  static getSsoDeeplinkPath(deeplink) {
    const value = String(deeplink || '').trim().toLowerCase();
    if (!value) {
      return SSO_DEFAULT_REDIRECT_PATH;
    }
    return Object.prototype.hasOwnProperty.call(SSO_DEEPLINK_PAGES, value) ? SSO_DEEPLINK_PAGES[value] : null;
  }

  // a stored deeplink path is only opened when its page is still one of the allowed deeplink pages
  static isAllowedDeeplinkPath(redirectPath) {
    const page = String(redirectPath || '').split('?')[0];
    return page === SSO_DEFAULT_REDIRECT_PATH
      || Object.values(SSO_DEEPLINK_PAGES).includes(page)
      || Object.values(SSO_DEEPLINK_HISTORY_PAGES).includes(page);
  }

  // companies whose care plans a deeplink may use: the api client's company and the member's own company
  // (the member is already checked to be that company or one of its child companies)
  static deeplinkPlanCompanies(clientCompanyId, accountHolder) {
    const memberCompanyId = Number(accountHolder && (accountHolder.companyId || accountHolder.employer_id)) || 0;
    return [Number(clientCompanyId), memberCompanyId].filter(Boolean);
  }

  static sendDeeplinkPlanError(res, reason) {
    const errors = {
      not_found: [STATUS_CODE.HTTP_400_BAD_REQUEST, messages.sso_plan_not_found],
      other_company: [STATUS_CODE.HTTP_403_FORBIDDEN, messages.sso_plan_other_company],
      inactive: [STATUS_CODE.HTTP_400_BAD_REQUEST, messages.sso_plan_inactive],
      not_started: [STATUS_CODE.HTTP_400_BAD_REQUEST, messages.sso_plan_not_started],
      expired: [STATUS_CODE.HTTP_400_BAD_REQUEST, messages.sso_plan_expired],
    };
    const [status, message] = errors[reason] || errors.not_found;
    return CommonHelper.sendErrorUnencrypt(res, status, message);
  }

  // what the client and the patient frontend get to know about the allowed plan
  static deeplinkPlanDetails(plan) {
    return {
      plan_id: plan.plan_code,   // the value the client sent as plan_id
      care_plan_id: plan.id,     // careplans.id
      name: plan.packageName,
      valid_from: plan.validFrom || null,
      valid_upto: plan.validUpto || null,
    };
  }

  // the login token (jwtAuth) is verified first, then the member_id is looked up in the patient table and has to be
  // the logged in patient or one of its dependants, the frontend url for the deeplink is returned with the member details,
  // planId is added to the url as plan_id
  static async ssoDeeplink(req, res, next) {
  
    try {
      const { member_id, first_name, last_name, mobile, email, gender, dob, deeplink, planId, plan_id } = req.body;
      const planCode = String(plan_id ?? '').trim();
      // planId is the older camelCase name of the field, when it is still sent it has to be the same plan
      if (planCode && planId !== undefined && planId !== null && String(planId).trim() !== '' && String(planId).trim() !== planCode) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.sso_plan_mismatch);
      }

      const member = await PatientService.findMemberOfPatient(email, member_id);
      if (!member) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_403_FORBIDDEN, messages.sso_member_not_found);
      }

      const pageUrl = AuthController.getSsoDeeplinkUrl(deeplink);
      if (pageUrl === null) {
        const allowedPages = Object.keys(SSO_DEEPLINK_PAGES).join(', ');
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_400_BAD_REQUEST, `Invalid deeplink, allowed values: ${allowedPages}`);
      }

      const accountHolder = member;
      if (!req.apiClient || !await PatientService.isPatientOfClientCompany(accountHolder, req.apiClient.id)) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_403_FORBIDDEN, messages.sso_user_other_client);
      }

      // when plan_id is empty, return empty redirect_url and skip plan validation
      if (!planCode) {
        const baseUrl = String(PATIENT_FRONTEND_URL || '').replace(/\/+$/, '');
        const expiresAt = new Date(Date.now() + SSO_DEEPLINK_EXPIRY_SECONDS * 1000);

        const deeplinkKey = String(deeplink || '').trim().toLowerCase();
        const historyPath = SSO_DEEPLINK_HISTORY_PAGES[deeplinkKey] || null;
        let view_history_url = null;
        if (historyPath) {
          const historyCode = crypto.randomBytes(32).toString('hex');
          const historyCodeHash = crypto.createHash('sha256').update(historyCode).digest('hex');
          await SsoDeeplinkCode.create({
            codeHash: historyCodeHash, patientId: member.id, companyId: req.apiClient.id,
            redirectPath: historyPath, expiresAt,
            memberId: String(member_id).trim(), planCode: null, carePlanId: null,
          });
          view_history_url = `${baseUrl}/deeplink?code=${historyCode}`;
        }

        return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.sso_deeplink_success, {
          redirect_url: '',
          view_history_url,
          expires_in: SSO_DEEPLINK_EXPIRY_SECONDS,
          deeplink,
          member: {
            patient_id: member.id,
            member_id,
            first_name: first_name || member.first_name,
            last_name: last_name || member.last_name,
            mobile: mobile || member.phone,
            email: email || member.email,
            gender: gender || member.gender,
            dob: dob || member.dateofbirth,
          },
          planId: null,
          plan: null,
        });
      }

      // the plan has to be assigned to the client's company (or to the member's own company under it) and usable today
      const { plan, reason: planReason } = await CarePlanService.getAllowedCompanyPlan(planCode, AuthController.deeplinkPlanCompanies(req.apiClient.id, accountHolder));
      if (!plan) {
        return AuthController.sendDeeplinkPlanError(res, planReason);
      }

      // the url only carries a one time code (no login token), the page, company, member and plan are kept on the server
      // and checked again by /sso-deeplink-verify when the link is opened
      const pagePath = AuthController.getSsoDeeplinkPath(deeplink);
      const redirectPath = `${pagePath}?plan_id=${encodeURIComponent(plan.plan_code)}`;
      const code = crypto.randomBytes(32).toString('hex');
      const codeHash = crypto.createHash('sha256').update(code).digest('hex');
      const expiresAt = new Date(Date.now() + SSO_DEEPLINK_EXPIRY_SECONDS * 1000);
      await SsoDeeplinkCode.create({
        codeHash, patientId: member.id, companyId: req.apiClient.id, redirectPath, expiresAt,
        memberId: String(member_id).trim(), planCode: plan.plan_code, carePlanId: plan.id,
      });

      const baseUrl = String(PATIENT_FRONTEND_URL || '').replace(/\/+$/, '');
      const redirect_url = `${baseUrl}/deeplink?code=${code}`;

      const deeplinkKey = String(deeplink || '').trim().toLowerCase();
      const historyPath = SSO_DEEPLINK_HISTORY_PAGES[deeplinkKey] || null;
      let view_history_url = null;
      if (historyPath) {
        const historyRedirectPath = `${historyPath}?plan_id=${encodeURIComponent(plan.plan_code)}`;
        const historyCode = crypto.randomBytes(32).toString('hex');
        const historyCodeHash = crypto.createHash('sha256').update(historyCode).digest('hex');
        await SsoDeeplinkCode.create({
          codeHash: historyCodeHash, patientId: member.id, companyId: req.apiClient.id,
          redirectPath: historyRedirectPath, expiresAt,
          memberId: String(member_id).trim(), planCode: plan.plan_code, carePlanId: plan.id,
        });
        view_history_url = `${baseUrl}/deeplink?code=${historyCode}`;
      }

      return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.sso_deeplink_success, {
        redirect_url,
        view_history_url,
        expires_in: SSO_DEEPLINK_EXPIRY_SECONDS,
        deeplink,
        member: {
          patient_id: member.id,
          member_id,
          first_name: first_name || member.first_name,
          last_name: last_name || member.last_name,
          mobile: mobile || member.phone,
          email: email || member.email,
          gender: gender || member.gender,
          dob: dob || member.dateofbirth,
        },
        planId: plan.plan_code,
        plan: AuthController.deeplinkPlanDetails(plan),
      });
    } catch (error) {
      console.log(error);
      AuthController.logAuthError(error, req);
      return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
    }
  }

  // generate a one time sso login code for a patient, the patient portal exchanges the code for the login token
  static async ssoGenerateCode(req, res, next) {
    try {
      const { patient_id } = req.body;
      const patient = await Patient.findOne({ where: { id: patient_id } });
      // a care navigator may only create a code for a patient of the companies it manages (sync key callers are trusted servers)
      const outOfScope = patient && req.user && !(req.careCompanyIds || []).includes(Number(patient.employer_id));
      if (!patient || outOfScope) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.sso_patient_not_found);
      }

      const code = crypto.randomBytes(32).toString('hex');
      const codeHash = crypto.createHash('sha256').update(code).digest('hex');
      const expiresAt = new Date(Date.now() + SSO_CODE_EXPIRY_SECONDS * 1000);
      await SsoLoginCode.create({ codeHash, patientId: patient.id, companyId: patient.companyId || 0, expiresAt });
      if (req.user && req.user.role === 'careNavigator') {
        ssoCodeActors.set(codeHash, req.user.id);
        setTimeout(() => ssoCodeActors.delete(codeHash), SSO_CODE_EXPIRY_SECONDS * 1000).unref();
        console.info(`[audit] careNavigator ${req.user.id} created sso code for patient ${patient.id}`);
      }

      const login_url = `${PATIENT_FRONTEND_URL}/sso-login?code=${code}`;
      return CommonHelper.sendSuccessUnencrypt(res, true, STATUS_CODE.HTTP_200_OK, messages.sso_code_generated, { code, expires_in: SSO_CODE_EXPIRY_SECONDS, login_url });
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
    }
  }

  // exchange a one time sso code for the login token, a code can be used only once and only before it expires
  static async ssoVerifyCode(req, res, next) {
    try {
      const codeHash = crypto.createHash('sha256').update(req.body.code).digest('hex');
      const ssoCode = await SsoLoginCode.findOne({ where: { codeHash } });
      if (!ssoCode || ssoCode.usedAt || new Date(ssoCode.expiresAt) < new Date()) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, messages.sso_invalid_code);
      }

      // mark the code as used, the usedAt check stops the same code being used by two requests at once
      const [updatedRows] = await SsoLoginCode.update({ usedAt: new Date() }, { where: { id: ssoCode.id, usedAt: null } });
      if (updatedRows !== 1) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, messages.sso_invalid_code);
      }

      const patient = await Patient.findOne({ where: { id: ssoCode.patientId } });
      if (!patient) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_404_NOT_FOUND, "No patient found with the provided email.");
      }
      const actorId = ssoCodeActors.get(codeHash);
      ssoCodeActors.delete(codeHash);
      return await AuthController.ssoLoginResponse(res, patient, {}, actorId ? { act: 'careNavigator', actId: actorId } : {});
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
    }
  }

  // exchange a one time deeplink code (/deeplink?code=) for the login token, the code works once, only before it
  // expires, only while the member still belongs to the company that created it and only for the stored page
  static async ssoDeeplinkVerify(req, res, next) {
    try {
      const codeHash = crypto.createHash('sha256').update(req.body.code).digest('hex');
      const deeplinkCode = await SsoDeeplinkCode.findOne({ where: { codeHash } });
      if (!deeplinkCode || deeplinkCode.usedAt || new Date(deeplinkCode.expiresAt) < new Date()) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, messages.sso_invalid_deeplink);
      }

      // mark the code as used, the usedAt check stops the same code being used by two requests at once
      const [updatedRows] = await SsoDeeplinkCode.update({ usedAt: new Date() }, { where: { id: deeplinkCode.id, usedAt: null } });
      if (updatedRows !== 1) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, messages.sso_invalid_deeplink);
      }

      const patient = await Patient.findOne({ where: { id: deeplinkCode.patientId } });
      if (!patient || await AuthService.isPatientDisabled(patient.id)) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, messages.sso_invalid_deeplink);
      }

      // a dependant is checked through its account holder, the company must still be active and still own the patient
      const accountHolder = patient.parent_id ? await Patient.findOne({ where: { id: patient.parent_id } }) : patient;
      if (!await PatientService.isPatientOfClientCompany(accountHolder, deeplinkCode.companyId)) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_403_FORBIDDEN, messages.sso_user_other_client);
      }

      // the stored page is checked again, only a path on the patient frontend is returned
      if (!AuthController.isAllowedDeeplinkPath(deeplinkCode.redirectPath)) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, messages.sso_invalid_deeplink);
      }

      // the member id is always required and must still be this patient's
      if (!deeplinkCode.memberId || !await PatientService.patientHasMemberId(patient.id, deeplinkCode.memberId)) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, messages.sso_invalid_deeplink);
      }

      const baseUrl = String(PATIENT_FRONTEND_URL || '').replace(/\/+$/, '');

      // codes created without a plan: return the login with no plan details
      if (!deeplinkCode.planCode && !deeplinkCode.carePlanId) {
        return await AuthController.ssoLoginResponse(res, patient, {
          redirect_path: deeplinkCode.redirectPath,
          redirect_url: `${baseUrl}${deeplinkCode.redirectPath}`,
          plan: null,
          embed_pharmacy: true,
        });
      }

      // the plan must still be assigned to the company and usable today, and still be the same plan row
      const { plan } = await CarePlanService.getAllowedCompanyPlan(deeplinkCode.planCode, AuthController.deeplinkPlanCompanies(deeplinkCode.companyId, accountHolder));
      if (!plan || Number(plan.id) !== Number(deeplinkCode.carePlanId)) {
        return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_403_FORBIDDEN, messages.sso_plan_no_longer_valid);
      }

      // the allowed plan goes into the signed login token (ssoPlanId = the plan_id the client sent, ssoCarePlanId =
      // careplans.id) so later calls can check that only this plan is used, and is returned for the frontend
      return await AuthController.ssoLoginResponse(res, patient, {
        redirect_path: deeplinkCode.redirectPath,
        redirect_url: `${baseUrl}${deeplinkCode.redirectPath}`,
        plan: AuthController.deeplinkPlanDetails(plan),
        embed_pharmacy: true,
      }, { ssoPlanId: plan.plan_code, ssoCarePlanId: plan.id });
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
    }
  }

  static async createUserBeforeEmailValidation(req, res, next){

       try { 
        const {employer_id,company_name,employee_name,employee_email,employee_mobile,employee_password,company_address} = req.body;
        const uuid = CommonHelper.generateUuidV4();  
        // Input string to hash
        const input = employee_password;
        // Create MD5 hash
        const hash_password = crypto.createHash('md5').update(input).digest('hex');        

        if(employer_id){
        //check company and create the company
          const companyDetails = await PatientService.getCompanyDetails(employer_id);       
          if(companyDetails[0]){              
            const company_id = companyDetails[0].id;
            const befor_email_valid = 1;     
            const is_domain_check = companyDetails[0].is_domain_check;
           // const domain_url = companyDetails[0].domain_url;
            const domainUrls = companyDetails[0].domain_url;
            const email = employee_email;
            if(is_domain_check){
              // const domain = email.split("@")[1]?.toLowerCase();
              // if (domain === domain_url) {
              //    // console.log("Valid company email");
              // } else {
              //     return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.invaliddomain);
              // }
              const domain = email.split("@")[1]?.trim().toLowerCase();
                const allowedDomains = domainUrls
                    ?.split(",")
                    .map(item => item.trim().toLowerCase())
                    .filter(Boolean);

                if (!allowedDomains?.includes(domain)) {
                    return CommonHelper.sendError(
                        res,
                        STATUS_CODE.HTTP_400_BAD_REQUEST,
                        messages.invaliddomain
                    );
                }
            }  
            const validate_token = '';
            const patientDEtails = await PatientService.createOrCheckPatient(employee_name,employee_email,employee_mobile,company_id,uuid,hash_password,company_name,company_address,befor_email_valid,validate_token);
            if(patientDEtails){
              if(patientDEtails == 1){
                  return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.user_signup);
              }
              const token = jwt.sign(
                { patientDEtails, purpose: EMAIL_VERIFY_PURPOSE },
                  JWT_SECRET,
                { expiresIn: "1d" } // expires in 1 day
              );

              // update toen to the valid
             
          // Construct verification URL
              const verificationLink = `${PATIENT_FRONTEND_URL}/verify-email?token=${token}`; 

              const { subject, html } = EmailTemplates.emailVerification({
                name: employee_name,
                corporateName: companyDetails[0].company_name || company_name,
                link: verificationLink,
                expiresIn: '24 hours', // matches the token's expiresIn: "1d" above
              });
              const msg = await emailHelperSMTP(patientDEtails, employee_email, subject, html);
              return CommonHelper.sendSuccess(res,true, STATUS_CODE.HTTP_200_OK, messages.user_signup_success,{});
            }else{
               return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.user_signup, {  });
            }           
          }else{     
             return CommonHelper.sendError(res,  STATUS_CODE.HTTP_400_BAD_REQUEST, messages.unauthorize_signup);     
          }       
        
      }else{
        return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.unauthorize_signup);     
      }     
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
    }

  }
  //verify email token
  static async verifyEmailPatient(req, res, next){
    try {     
      const token = req.query.token;
      let decoded;
      try {
        decoded = jwt.verify(String(token || ''), JWT_SECRET, { algorithms: ['HS256'] });
      } catch (err) {
        return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, "Invalid or expired link");
      }
      // only email verification tokens are accepted here, never a login token
      if(decoded.purpose === EMAIL_VERIFY_PURPOSE && decoded.patientDEtails && !decoded.id && !decoded.role){
        const patientd = decoded.patientDEtails;
        const patientDetailsData = await PatientService.getTempPatientDetails(patientd);
        // create patient or user
        if(patientDetailsData[0]){
            const befor_email_valid = 0;
            const validate_token = '';
            const employee_name = patientDetailsData[0].first_name;
            const employee_email = patientDetailsData[0].email;
            const employee_mobile = patientDetailsData[0].employee_mobile;
            const company_id = patientDetailsData[0].companyId;
            const uuid = patientDetailsData[0].uuid;
            const hash_password = patientDetailsData[0].password;
            const company_name = patientDetailsData[0].company_name;
            const company_address = patientDetailsData[0].company_address;  
            // check patient already created or not 
           
            const createdUserDetails = await PatientService.createOrCheckPatient(employee_name,employee_email,employee_mobile,company_id,uuid,hash_password,company_name,company_address,befor_email_valid,validate_token);
            await PatientService.updateStatusTempPatient(patientd);
            // create team and assigned doctor.
            if(createdUserDetails == 1){
              return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, "User Already exist.");
            }
            if(createdUserDetails != 1){            
              const  employer_id  = company_id;
              const  search  = '';
              const pId = createdUserDetails;
              if(pId){
                const doctors = await DoctorService.getDoctorsByEmployer(employer_id, search);
                if (doctors && doctors.length > 0) {
                      await Promise.all(
                      doctors.map(doctor => PatientService.assignedDoctorToPatient(doctor.id,pId))
                    );
                    console.log("All doctors have been assigned to the patient successfully.");
                  }
                }
              return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.userCreated, { createdUserDetails });
            }          
        }else{
          return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, "Invalid user");
        }       
      }else{
         return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, "Invalid user");
      }
      
  } catch (error) {
    AuthController.logAuthError(error, req);
    return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
  }
  }

  static async logout(req, res, next) {
    try {
      const token = getBearerToken(req);
      await AuthService.logout(token);
      return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.logoutSuccess, {});
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
    }
  }

  // sign up for the external employee (old flow, no email verification)
  // kept from main, route is restricted to server callers with the sync api key
  static async externalSignup(req, res, next){
     try {
        const {employer_id,company_name,employee_name,employee_email,employee_mobile,employee_password,company_address} = req.body;
        const uuid = CommonHelper.generateUuidV4();
        // Input string to hash
        const input = employee_password;
      // Create MD5 hash
      const hash_password = crypto.createHash('md5').update(input).digest('hex');

        if(employer_id){
        //check company and create the company
          const companyDetails = await PatientService.getCompanyDetails(employer_id);
          if(companyDetails[0]){
            const company_id = companyDetails[0].id;
            const befor_email_valid = 0;
            const validate_token = '';
            const patientDEtails = await PatientService.createOrCheckPatient(employee_name,employee_email,employee_mobile,company_id,uuid,hash_password,company_name,company_address,befor_email_valid,validate_token);
            if(patientDEtails == 1){

              const { employer_id } = company_id;
              const  search  = '';
              const doctors = await DoctorService.getDoctorsByEmployer(employer_id, search);

              return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.user_signup);
            }else{
               return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.userCreated, { patientDEtails });
            }

          }else{
             return CommonHelper.sendError(res,  STATUS_CODE.HTTP_400_BAD_REQUEST, messages.unauthorize_signup);
          }

      }else{
        return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.unauthorize_signup);
      }
    } catch (error) {
      AuthController.logAuthError(error, req);
      return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.serverError);
    }
  }

}

module.exports = AuthController;
