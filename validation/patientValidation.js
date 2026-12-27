const Joi = require('joi');
const { isOwnUpload } = require('./prescriptionValidator');

// profile image must be a file uploaded through /data/upload, the image already saved on the profile is always accepted
// (the controller passes the saved ones as context.storedImages so old images from another host keep working)
const isOwnProfileImage = (value, helpers) => {
    const storedImages = (helpers.prefs.context && helpers.prefs.context.storedImages) || [];
    if (storedImages.includes(value)) return value;
    return isOwnUpload(value, helpers);
};
const profileImageSchema = Joi.string().allow('', null).custom(isOwnProfileImage).messages({
    'string.uri': 'Profile image is invalid.'
});

const socialHistorySchema = Joi.object({
    smoking: Joi.string().valid('Past', 'Present', 'Never').allow(''),
    drinking: Joi.string().valid('Past', 'Present', 'Never').allow(''),
    drugs: Joi.string().valid('Past', 'Present', 'Never').allow(''),
    regular_exercise: Joi.string().valid('Past', 'Present', 'Never').allow(''),
    sexually_active: Joi.string().valid('Past', 'Present', 'Never').allow(''),
    martial_status: Joi.string().allow(''),
    no_of_children: Joi.number().integer().allow(0),
    job_description: Joi.string().allow(''),
    toxic_substance: Joi.string().allow(''),
});

const sexualEmotionalHistorySchema = Joi.object({
    sexual_transmitted_disease: Joi.string().valid('Yes', 'No').allow(''),
    use_condoms: Joi.string().valid('Yes', 'No').allow(''),
    birth_control: Joi.string().valid('Yes', 'No').allow(''),
    victim_abuse: Joi.string().valid('Yes', 'No').allow(''),
    is_pregnant: Joi.string().valid('Yes', 'No').allow(''),
    delivery_date: Joi.string().allow(''),
    no_of_pregnancy: Joi.number().integer().allow(0),
    type_of_pregnancy: Joi.string().allow(''),
    last_menstrual_period: Joi.string().allow(''),
});

const familyHistorySchema = Joi.object({
    breast_cancer: Joi.string().valid('Yes', 'No').allow(''),
    relation_breast_cancer: Joi.string().allow(''),
    colon_cancer: Joi.string().valid('Yes', 'No').allow(''),
    relation_colon_cancer: Joi.string().allow(''),
    prostate_cancer: Joi.string().valid('Yes', 'No').allow(''),
    relation_prostate_cancer: Joi.string().allow(''),
    skin_cancer: Joi.string().valid('Yes', 'No').allow(''),
    relation_skin_cancer: Joi.string().allow(''),
    ovarian_cancer: Joi.string().valid('Yes', 'No').allow(''),
    relation_ovarian_cancer: Joi.string().allow(''),
    lung_cancer: Joi.string().valid('Yes', 'No').allow(''),
    relation_lung_cancer: Joi.string().allow(''),
    other_cancer: Joi.string().valid('Yes', 'No').allow(''),
    relation_other_cancer: Joi.string().allow(''),
    diabetes: Joi.string().valid('Yes', 'No').allow(''),
    relation_diabetes: Joi.string().allow(''),
    hypertension: Joi.string().valid('Yes', 'No').allow(''),
    relation_hypertension: Joi.string().allow(''),
    heart_disease: Joi.string().valid('Yes', 'No').allow(''),
    relation_heart_disease: Joi.string().allow(''),
    lungs_problem: Joi.string().valid('Yes', 'No').allow(''),
    relation_lungs_problem: Joi.string().allow(''),
    other_problems: Joi.string().valid('Yes', 'No').allow(''),
    relation_other_problems: Joi.string().allow(''),
    alcoholism: Joi.string().valid('Yes', 'No').allow(''),
    relation_alcoholism: Joi.string().allow(''),
    drug_abuse: Joi.string().valid('Yes', 'No').allow(''),
    relation_drug_abuse: Joi.string().allow(''),
});

// one dependent of the profile form, extra fields the frontend sends (patientId, parentId, ...) still pass
const textOrNumber = Joi.alternatives().try(Joi.string().allow(''), Joi.number()).allow(null);
const dependentSchema = Joi.object({
    id: textOrNumber,
    fullname: Joi.string().allow('', null),
    email: Joi.string().trim().email({ tlds: { allow: false } }).allow('', null).messages({
        'string.email': 'Dependent email must be a valid email.'
    }),
    phone: textOrNumber,
    dateofbirth: Joi.string().allow('', null),
    gender: Joi.string().allow('', null),
    city: Joi.string().allow('', null),
    state: Joi.string().allow('', null),
    zip_code: textOrNumber,
    age: textOrNumber,
    profile_image: profileImageSchema,
    family_history: Joi.object().allow(null),
}).unknown(true);

const createOrUpdatePatientSchema = Joi.object({
    id: Joi.number().optional(),
    fullname: Joi.string().required(),
    email: Joi.string().required(),
    phone: Joi.string().required(),
    dateofbirth: Joi.string().required(),
    gender: Joi.string().required(),
    city: Joi.string().required(),
    state: Joi.string().required(),
    zip_code: Joi.string().required(),
    age: Joi.number().integer().allow(null),
    height: Joi.string().allow(''),
    weight: Joi.string().allow(''),
    bloodgroup: Joi.string().allow(''),
    emergency_contact: Joi.string().allow(''),
    profile_image: profileImageSchema,
    aadharcard: Joi.string().allow(''),
    abha_id: Joi.string().allow(''),
    past_operation_detail: Joi.string().allow(''),
    social_history: socialHistorySchema.allow(null),
    sexual_emotional_history: sexualEmotionalHistorySchema.allow(null),
    symptoms: Joi.array().items(Joi.string()).allow(null),
    vaccinations: Joi.array().items(Joi.string()).allow(null),
    consent: Joi.object().allow(null),
    religious_belief: Joi.object().allow(null),
    medications: Joi.array().items(Joi.string()).allow(null),
    medical_allergies: Joi.array().items(Joi.string()).allow(null),
    health_problems: Joi.array().items(Joi.string()).allow(null),
    family_history: Joi.object().allow(null),
    dependents: Joi.array().items(dependentSchema).allow(null),
});

// patient lookup of a company for the ohc backend, search matches the patient name or email
const companyPatientListSchema = Joi.object({
    companyId: Joi.number().integer().positive().required(),
    search: Joi.string().trim().max(100).allow('').optional(),
});

// create a patient of a company for the ohc backend, phone is optional
const ohcCreatePatientSchema = Joi.object({
    company_id: Joi.number().integer().positive().required(),
    email_id: Joi.string().trim().lowercase().email().max(255).required(),
    phone: Joi.string().trim().pattern(/^\+?[0-9]{7,15}$/).allow('', null).optional(),
    date_of_birth: Joi.date().iso().max('now').raw().required(),
    gender: Joi.string().trim().max(20).required(),
    first_name: Joi.string().trim().max(100).required(),
    last_name: Joi.string().trim().max(100).required(),
     age: Joi.string().trim().max(3).required(),
});

// ohc-sync call events, company_id is the company the ohc backend verified for its logged in user
const ohcCallTalkToDoctorSchema = Joi.object({
    company_id: Joi.number().integer().positive().required(),
    patient_id: Joi.number().integer().positive().required(),
    call_id: Joi.number().integer().positive().required(),
});

const ohcDeclineFromPatientSchema = Joi.object({
    company_id: Joi.number().integer().positive().required(),
    patient_id: Joi.number().integer().positive().required(),
    connect_doc_id: Joi.number().integer().positive().required(),
    doctor_id: Joi.number().integer().positive().allow(null).optional(),
});

// ohc-sync talk to doctor data, connect token / code and call status of one company patient
const ohcCompanyPatientSchema = Joi.object({
    company_id: Joi.number().integer().positive().required(),
    patient_id: Joi.number().integer().positive().required(),
});

// chat file of an ohc talk to doctor call, a base64 data url (DataService.uploadFile checks type and 10 MB size)
const ohcChatUploadSchema = Joi.object({
    company_id: Joi.number().integer().positive().required(),
    patient_id: Joi.number().integer().positive().required(),
    file: Joi.string().max(15 * 1024 * 1024).required(),
});

const ohcGetOpdSyncSchema = Joi.object({
    company_id: Joi.number().integer().positive().required(),
    patient_id: Joi.number().integer().positive().optional(),
    from_date: Joi.string().trim().isoDate().optional(),
    to_date: Joi.string().trim().isoDate().optional(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
});

const ohcSyncOpdSchema = Joi.object({
    company_id: Joi.number().integer().positive().required(),
    email_id: Joi.string().trim().lowercase().email().max(255).required(),
    phone: Joi.string().trim().pattern(/^\+?[0-9]{7,15}$/).allow('', null).optional(),
    date_of_birth: Joi.string().trim().max(20).required(),
    gender: Joi.string().trim().max(20).required(),
    first_name: Joi.string().trim().max(100).required(),
    last_name: Joi.string().trim().max(100).required(),
    age: Joi.string().trim().max(3).required(),
    opdInfo: Joi.object().allow(null).optional(),
    opdInfoDetails: Joi.alternatives().try(Joi.array().items(Joi.object()), Joi.object()).allow(null).optional(),
    doctorOpd: Joi.object().allow(null).optional(),
    doctorOpdDetails: Joi.alternatives().try(Joi.array().items(Joi.object()), Joi.object()).allow(null).optional(),
    consumptionRegister: Joi.alternatives().try(Joi.array().items(Joi.object()), Joi.object()).allow(null).optional(),
});

module.exports = {
    ohcChatUploadSchema,
    ohcCompanyPatientSchema,
    ohcCallTalkToDoctorSchema,
    ohcDeclineFromPatientSchema,
    createOrUpdatePatientSchema,
    companyPatientListSchema,
    ohcCreatePatientSchema,
    ohcSyncOpdSchema,
    ohcGetOpdSyncSchema,
};
