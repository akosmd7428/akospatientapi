const PatientDetail = require('../models/patientDetailModel');
const PatientFamilyHistory = require('../models/patientFamilyHistoryModel');
const { sequelizeDB1 } = require('../models');
const { QueryTypes } = require('sequelize');
const Patient = require('../models/patientModel');
const ConnectedCompaniesPatient = require('../models/connectedCompaniesPatient');
const fs = require('fs').promises;    
const path = require('path');
const { PATIENT_BACKEND_URL } = require('../config/secret');
const PatientPrescriptionDetails = require('../models/patientPrescriptionDetails');
const MedicinePrescribed = require('../models/medicinePrescribed');
const PatientGeneralPrescription = require('../models/patientGeneralPrescription');
const Prescription = require('../models/prescription');
const PatientFile = require('../models/patientFileModel');
const PatientFolder = require('../models/patientFoldersModel');
const Doctor = require('../models/doctorModel');
const Appointment = require('../models/appointmentModel');
const CarePlan = require('../models/carePlan');
const crypto = require('crypto');
// most patients returned by the company patient lookup (ohc sync)
const COMPANY_PATIENT_LOOKUP_LIMIT = 50;

class PatientService {

    static async getProfileByEmail(email) {
        try {
            return await Patient.findOne({ where: { email, parent_id: 0 } });
        } catch (error) {
            console.error("Error in getProfileByEmail:", error);
            throw new Error("Error fetching profile by email");
        }
    }

    static async getProfileByEmailId(email) {
        try {
            return await Patient.findOne({ where: { email } });
        } catch (error) {
            console.error("Error in getProfileByEmail:", error);
            throw new Error("Error fetching profile by email");
        }
    }

    static async getProfileByPatientId(patientId) {
        try {
            return await ConnectedCompaniesPatient.findOne({ where: { patientId } });
        } catch (error) {
            console.error("Error in getProfileByPatientId:", error);
            throw new Error("Error fetching profile by id");
        }
    }
    
    static async getPatientProfileDetails(patientId) {
        const patientQuery = `
            SELECT 
                p.id as patientId,
                p.parent_id as parentId,
                p.first_name,
                p.last_name,
                p.email,
                p.phone,
                p.dateofbirth,
                p.gender,
                p.address1 AS address,
                p.city,
                p.state,
                p.zip_code,
                p.isFirstLogin,
                p.isProfileCompleted,
                p.state,
                pd.age,
                pd.height,
                pd.weight,
                pd.bloodgroup,
                pd.emergency_contact,
                pd.profile_image,
                pd.aadharcard,
                pd.abha_id,
                pd.past_operation_detail,
                pd.social_history,
                pd.sexual_emotional_history,
                pd.symptoms,
                pd.vaccinations,
                pd.consent,
                pd.religious_belief,
                pd.medications,
                pd.medical_allergies,
                pd.health_problems
            FROM patient p
            LEFT JOIN patientDetails pd ON p.id = pd.patientId
            WHERE p.id = :patientId
        `;

        const familyHistoryQuery = `
            SELECT 
                breast_cancer,
                relation_breast_cancer,
                colon_cancer,
                relation_colon_cancer,
                prostate_cancer,
                relation_prostate_cancer,
                skin_cancer,
                relation_skin_cancer,
                ovarian_cancer,
                relation_ovarian_cancer,
                lung_cancer,
                relation_lung_cancer,
                other_cancer,
                relation_other_cancer,
                diabetes,
                relation_diabetes,
                hypertension,
                relation_hypertension,
                heart_disease,
                relation_heart_disease,
                lungs_problem,
                relation_lungs_problem,
                other_problems,
                relation_other_problems,
                alcoholism,
                relation_alcoholism,
                drug_abuse,
                relation_drug_abuse
            FROM patientFamilyHistory
            WHERE patientId = :patientId
        `;

        const dependentsQuery = `
            SELECT 
                p.id as dependentId,
                p.parent_id as parentId,
                p.first_name,
                p.last_name,
                p.email,
                p.phone,
                p.dateofbirth,
                p.gender,
                p.address1 AS address,
                p.city,
                p.state,
                p.zip_code,
                p.isFirstLogin,
                p.isProfileCompleted,
                pd.age,
                pd.height,
                pd.weight,
                pd.bloodgroup,
                pd.emergency_contact,
                pd.profile_image,
                pd.aadharcard,
                pd.abha_id,
                pd.past_operation_detail,
                pd.social_history,
                pd.sexual_emotional_history,
                pd.symptoms,
                pd.vaccinations,
                pd.consent,
                pd.religious_belief,
                pd.medications,
                pd.medical_allergies,
                pd.health_problems
            FROM patient p
            LEFT JOIN patientDetails pd ON p.id = pd.patientId
            WHERE p.parent_id = :patientId
        `;

        const dependentsFamilyHistoryQuery = `
            SELECT 
                p.id as dependentId,
                pfh.breast_cancer,
                pfh.relation_breast_cancer,
                pfh.colon_cancer,
                pfh.relation_colon_cancer,
                pfh.prostate_cancer,
                pfh.relation_prostate_cancer,
                pfh.skin_cancer,
                pfh.relation_skin_cancer,
                pfh.ovarian_cancer,
                pfh.relation_ovarian_cancer,
                pfh.lung_cancer,
                pfh.relation_lung_cancer,
                pfh.other_cancer,
                pfh.relation_other_cancer,
                pfh.diabetes,
                pfh.relation_diabetes,
                pfh.hypertension,
                pfh.relation_hypertension,
                pfh.heart_disease,
                pfh.relation_heart_disease,
                pfh.lungs_problem,
                pfh.relation_lungs_problem,
                pfh.other_problems,
                pfh.relation_other_problems,
                pfh.alcoholism,
                pfh.relation_alcoholism,
                pfh.drug_abuse,
                pfh.relation_drug_abuse
            FROM patient p
            LEFT JOIN patientFamilyHistory pfh ON p.id = pfh.patientId
            WHERE p.parent_id = :patientId
        `;

        const patientData = await sequelizeDB1.query(patientQuery, {
            replacements: { patientId },
            type: QueryTypes.SELECT,
        });

        if (patientData.length === 0) {
            throw new Error('Patient not found');
        }

        const familyHistoryData = await sequelizeDB1.query(familyHistoryQuery, {
            replacements: { patientId },
            type: QueryTypes.SELECT,
        });

        const dependentsData = await sequelizeDB1.query(dependentsQuery, {
            replacements: { patientId },
            type: QueryTypes.SELECT,
        });

        const dependentsFamilyHistoryData = await sequelizeDB1.query(dependentsFamilyHistoryQuery, {
            replacements: { patientId },
            type: QueryTypes.SELECT,
        });

        const patient = patientData[0];

        const response = {
            patientId: patient.patientId,
            parentId: patient.parentId,
            fullname: patient.first_name + ' ' + patient.last_name,
            email: patient.email,
            phone: patient.phone,
            dateofbirth: patient.dateofbirth,
            gender: patient.gender,
            address: patient.address,
            city: patient.city,
            state: patient.state,
            zip_code: patient.zip_code,
            isFirstLogin: patient.isFirstLogin,
            isProfileCompleted: patient.isProfileCompleted,
            age: patient.age,
            height: patient.height,
            weight: patient.weight,
            bloodgroup: patient.bloodgroup,
            emergency_contact: patient.emergency_contact,
            profile_image: patient.profile_image,
            aadharcard: patient.aadharcard,
            abha_id: patient.abha_id,
            past_operation_detail: patient.past_operation_detail,
            social_history: patient.social_history,
            sexual_emotional_history: patient.sexual_emotional_history,
            symptoms: patient.symptoms,
            vaccinations: patient.vaccinations,
            consent: patient.consent,
            religious_belief: patient.religious_belief,
            medications: patient.medications,
            medical_allergies: patient.medical_allergies,
            health_problems: patient.health_problems,
            family_history: familyHistoryData.length > 0 ? familyHistoryData[0] : {},
            dependents: dependentsData.map(dep => {
                const familyHistory = dependentsFamilyHistoryData.find(fh => fh.dependentId === dep.dependentId);
                return {
                    patientId: dep.dependentId,
                    parentId: dep.parentId,
                    fullname: dep.first_name + ' ' + dep.last_name,
                    email: dep.email,
                    phone: dep.phone,
                    dateofbirth: dep.dateofbirth,
                    gender: dep.gender,
                    address: dep.address,
                    city: dep.city,
                    state: dep.state,
                    zip_code: dep.zip_code,
                    isFirstLogin: dep.isFirstLogin,
                    isProfileCompleted: dep.isProfileCompleted,
                    age: dep.age,
                    height: dep.height,
                    weight: dep.weight,
                    bloodgroup: dep.bloodgroup,
                    emergency_contact: dep.emergency_contact,
                    profile_image: dep.profile_image,
                    aadharcard: dep.aadharcard,
                    abha_id: dep.abha_id,
                    past_operation_detail: dep.past_operation_detail,
                    social_history: dep.social_history,
                    sexual_emotional_history: dep.sexual_emotional_history,
                    symptoms: dep.symptoms,
                    vaccinations: dep.vaccinations,
                    consent: dep.consent,
                    religious_belief: dep.religious_belief,
                    medications: dep.medications,
                    medical_allergies: dep.medical_allergies,
                    health_problems: dep.health_problems,
                    family_history: familyHistory ? {
                        breast_cancer: familyHistory.breast_cancer,
                        relation_breast_cancer: familyHistory.relation_breast_cancer,
                        colon_cancer: familyHistory.colon_cancer,
                        relation_colon_cancer: familyHistory.relation_colon_cancer,
                        prostate_cancer: familyHistory.prostate_cancer,
                        relation_prostate_cancer: familyHistory.relation_prostate_cancer,
                        skin_cancer: familyHistory.skin_cancer,
                        relation_skin_cancer: familyHistory.relation_skin_cancer,
                        ovarian_cancer: familyHistory.ovarian_cancer,
                        relation_ovarian_cancer: familyHistory.relation_ovarian_cancer,
                        lung_cancer: familyHistory.lung_cancer,
                        relation_lung_cancer: familyHistory.relation_lung_cancer,
                        other_cancer: familyHistory.other_cancer,
                        relation_other_cancer: familyHistory.relation_other_cancer,
                        diabetes: familyHistory.diabetes,
                        relation_diabetes: familyHistory.relation_diabetes,
                        hypertension: familyHistory.hypertension,
                        relation_hypertension: familyHistory.relation_hypertension,
                        heart_disease: familyHistory.heart_disease,
                        relation_heart_disease: familyHistory.relation_heart_disease,
                        lungs_problem: familyHistory.lungs_problem,
                        relation_lungs_problem: familyHistory.relation_lungs_problem,
                        other_problems: familyHistory.other_problems,
                        relation_other_problems: familyHistory.relation_other_problems,
                        alcoholism: familyHistory.alcoholism,
                        relation_alcoholism: familyHistory.relation_alcoholism,
                        drug_abuse: familyHistory.drug_abuse,
                        relation_drug_abuse: familyHistory.relation_drug_abuse
                    } : {}
                }
            })
        };

        return response;
    }

    static async createOrUpdatePatientProfile(data, patientId, isChild = false) {
        try {
            const {
                age,
                height,
                weight,
                bloodgroup,
                emergency_contact,
                profile_image,
                aadharcard,
                abha_id,
                past_operation_detail,
                social_history,
                sexual_emotional_history,
                symptoms,
                vaccinations,
                consent,
                religious_belief,
                medications,
                medical_allergies,
                health_problems,
                family_history,
            } = data;

            // Save profile image if provided
            let profileImagePath = null;
            if (profile_image != "" || profile_image != null) {
                // profileImagePath = await this.saveImage(profile_image.buffer, profile_image.extension, 'profile');
                // profileImagePath = await this.saveImage(profile_image, 'profile');
            }

            const patientDetailData = {
                patientId,
                age,
                height,
                weight,
                bloodgroup,
                emergency_contact,
                profile_image: profile_image,
                aadharcard,
                abha_id,
                past_operation_detail,
                social_history,
                sexual_emotional_history,
                symptoms,
                vaccinations,
                consent,
                religious_belief,
                medications,
                medical_allergies,
                health_problems,
                isChild: isChild == true ? 1 : 0,
            };

            // Upsert patient details
            let patientDetail = await PatientDetail.findOne({ where: { patientId } });
            if (patientDetail) {
                await PatientDetail.update(patientDetailData, { where: { patientId } });
            } else {
                await PatientDetail.create(patientDetailData);
            }

            // Upsert patient family history
            // family_history comes from the request, spread it first so it can't override the row owner or id
            const { id: _ignoredId, patientId: _ignoredPatientId, ...familyHistoryFields } = family_history || {};
            const familyHistoryData = {
                ...familyHistoryFields,
                patientId,
                isChild: isChild == true ? 1 : 0,
            };

            let patientFamilyHistory = await PatientFamilyHistory.findOne({ where: { patientId } });
            if (patientFamilyHistory) {
                await PatientFamilyHistory.update(familyHistoryData, { where: { patientId } });
            } else {
                await PatientFamilyHistory.create(familyHistoryData);
            }

        } catch (error) {
            console.error("Error while creating or updating patient profile:", error);
            throw new Error("Error while creating or updating patient profile");
        }
    }

    // static async saveImage(base64Image, type) {
    //     try {
    //         if (!base64Image) return null;
    //         const base64Data = base64Image.replace(/^data:image\/\w+;base64,/, '');
    //         const buffer = Buffer.from(base64Data, 'base64');
    //         const year = new Date().getFullYear();
    //         const month = new Date().getMonth() + 1;
    //         const timestamp = Date.now();
    //         const extension = 'jpg';
    //         const fileName = `${type}_${timestamp}.${extension}`;
    //         const dir = path.join(__dirname, '..', 'assets', year.toString(), month.toString());
    //         const filePath = path.join(dir, fileName);
    //         const filePathFinal = `${PATIENT_BACKEND_URL}/assets/${year}/${month}/${fileName}`;

    //         await fs.mkdir(dir, { recursive: true });
    //         await fs.writeFile(filePath, buffer);

    //         return filePathFinal;

    //     } catch (error) {
    //         console.error("Error while saving image:", error);
    //         throw new Error("Error while saving image");
    //     }
    // }

    // unused: nothing calls this any more (profile images come from /data/upload)
    // extension and type never reach the file path as given: the extension must be on the allow list and the
    // type is reduced to letters and digits, so a value like '../../index.js' cannot write outside assets/
    static async saveImage(buffer, extension, type) {
        try {
            if (!buffer) throw new Error("No image data provided");

            // Extract the image extension from MIME type
            // const extension = mimeType.split('/')[1];
            if (!extension) throw new Error("Unable to determine file extension");
            const safeExtension = String(extension).toLowerCase();
            if (!['jpg', 'jpeg', 'png', 'pdf'].includes(safeExtension)) throw new Error("File type not allowed");
            const safeType = String(type).replace(/[^a-z0-9]/gi, '') || 'file';

            // Generate file paths
            const year = new Date().getFullYear();
            const month = (new Date().getMonth() + 1).toString().padStart(2, '0');
            const fileName = `${safeType}_${crypto.randomBytes(16).toString('hex')}.${safeExtension}`;
            const dir = path.join(__dirname, '..', 'assets', year.toString(), month);
            const filePath = path.join(dir, fileName);
            const filePathFinal = `${PATIENT_BACKEND_URL}/assets/${year}/${month}/${fileName}`;

            // Ensure the directory exists
            await fs.mkdir(dir, { recursive: true });

            // Write the image file
            await fs.writeFile(filePath, buffer);

            return filePathFinal;

        } catch (error) {
            console.error("Error while saving image:", error);
            throw new Error("Error while saving image");
        }
    }

    static async getPatientDetailsByEmail(patientEmail, patient) {
        let query;
        if(patient.parent_id == 0){
            query = `
            SELECT
                ccp.patientId AS loggedPatientId,
                p.parent_id,
                p.uniquePatientId,
                p.first_name,
                p.last_name,
                p.email,
                p.phone,
                p.address1 AS address,
                p.city,
                p.state,
                p.zip_code,
                p.uuid,
                p.role,
                p.isFirstLogin,
                p.isProfileCompleted,
                ccp.companyId,
                wc.company_name,
                pd.profile_image as profilePic,
                pd.height,
                pd.weight,
                pd.age,
                p.gender,
                p.dateofbirth AS dob,
                pd.bloodgroup,
                pd.symptoms,
                pd.vaccinations,
                pd.medications,
                pd.medical_allergies,
                pd.health_problems
            FROM
                connectedCompaniesPatient ccp
            JOIN
                patient p ON ccp.patientId = p.id
            LEFT JOIN
                patientDetails pd ON ccp.patientId = pd.patientId
            LEFT JOIN
                worksman_company_list wc ON ccp.companyId = wc.id
            WHERE
                ccp.patientEmail = :patientEmail
                AND ccp.isActive = true
                AND (ccp.connectionType = 2 OR wc.id IS NOT NULL);
            `;
        }else{
            query = `
            SELECT
                p.id AS loggedPatientId,
                p.parent_id,
                p.uniquePatientId,
                p.first_name,
                p.last_name,
                p.email,
                p.phone,
                p.city,
                p.state,
                p.zip_code,
                p.uuid,
                p.role,
                p.isFirstLogin,
                p.isProfileCompleted,
                ccp.companyId,
                wc.company_name,
                pd.profile_image as profilePic,
                pd.height,
                pd.weight,
                pd.age,
                p.gender,
                p.dateofbirth AS dob,
                pd.bloodgroup,
                pd.symptoms,
                pd.vaccinations,
                pd.medications,
                pd.medical_allergies,
                pd.health_problems
            FROM
                connectedCompaniesPatient ccp
            JOIN
                patient p ON ccp.patientId = p.parent_id
            LEFT JOIN
                patientDetails pd ON p.id = pd.patientId
            LEFT JOIN
                worksman_company_list wc ON ccp.companyId = wc.id
            WHERE
                p.email = :patientEmail
                AND ccp.isActive = true
                AND (ccp.connectionType = 2 OR wc.id IS NOT NULL);
            `;
        }
    
        const result = await sequelizeDB1.query(query, {
            replacements: { patientEmail },
            type: QueryTypes.SELECT
        });

        return result;
    }
    
    // true when the patient (or the parent of a dependent) belongs to one of the given companies
    static async isPatientInCompanies(patientId, companyIds) {
        const [row] = await sequelizeDB1.query(
            `SELECT 1 AS found
             FROM patient p
             LEFT JOIN patient parent ON parent.id = p.parent_id
             WHERE p.id = :patientId
                AND (p.employer_id IN (:companyIds) OR parent.employer_id IN (:companyIds))
             LIMIT 1`,
            { replacements: { patientId, companyIds }, type: QueryTypes.SELECT }
        );
        return !!row;
    }

    // true when the company is one the patient (or the parent of a dependent) is connected to
    static async isPatientConnectedToCompany(patientId, companyId) {
        const [row] = await sequelizeDB1.query(
            `SELECT 1 AS found
             FROM patient p
             JOIN connectedCompaniesPatient ccp ON ccp.patientId IN (p.id, p.parent_id)
             WHERE p.id = :patientId
                AND ccp.companyId = :companyId
                AND ccp.isActive = true
             LIMIT 1`,
            { replacements: { patientId, companyId }, type: QueryTypes.SELECT }
        );
        return !!row;
    }

    // true when the doctor is linked to the patient: on the call (call log doctor, its waiting room provider, or a group call
    // of one of its groups that no doctor has taken yet), on an appointment, or in the patient's care team (only without a call).
    // callId limits the check to that call and the call must be this patient's, patientId 0 means any patient on the call
    static async isDoctorLinkedToPatient(doctor, patientId, callId = null) {
        const doctorId = parseInt(doctor && doctor.id, 10) || 0;
        const email = (doctor && doctor.email) || '';
        const pid = parseInt(patientId, 10) || 0;
        const cid = callId ? parseInt(callId, 10) : 0;
        if (!doctorId || Number.isNaN(cid) || (!pid && !cid)) return false;

        const connectIds = `SELECT cp.id FROM connect_provider cp WHERE cp.doctor_id = :doctorId OR (cp.email = :email AND :email <> '')`;
        const [row] = await sequelizeDB1.query(
            `SELECT 1 AS found FROM connect_call_log ccl
             WHERE (:callId = 0 OR ccl.call_id = :callId)
                AND (:patientId = 0 OR ccl.patient_id = :patientId)
                AND ccl.doctor_id = :doctorId
             UNION ALL
             SELECT 1 AS found FROM connect_waiting_room cwr
             LEFT JOIN connect_call_log ccl ON ccl.call_id = cwr.call_id
             WHERE (:callId = 0 OR cwr.call_id = :callId)
                AND (:patientId = 0 OR cwr.patient_id = :patientId)
                AND (cwr.pcp_doctor_id IN (${connectIds})
                    OR (cwr.group_id <> 0 AND (ccl.doctor_id IS NULL OR ccl.doctor_id = 0)
                        AND cwr.group_id IN (SELECT cpg.group_id FROM connect_provider_groups cpg WHERE cpg.connect_provider_id IN (${connectIds}))))
             UNION ALL
             SELECT 1 AS found FROM appointments a
             LEFT JOIN connect_call_log ccl ON ccl.appointmentId = a.id
             WHERE a.doctorId = :doctorId
                AND (:patientId = 0 OR a.patientId = :patientId)
                AND (:callId = 0 OR ccl.call_id = :callId OR a.callId = :callId)
             UNION ALL
             SELECT 1 AS found FROM patientCareTeam pct
             WHERE :callId = 0 AND pct.patientId = :patientId AND pct.doctorId = :doctorId
             LIMIT 1`,
            { replacements: { doctorId, email, patientId: pid, callId: cid }, type: QueryTypes.SELECT }
        );
        return !!row;
    }

    static async getProfileByPatientEmail(patientEmail) {
        try {
            return await ConnectedCompaniesPatient.findOne({ where: { patientEmail } });
        } catch (error) {
            throw new Error("Error fetching profile by email");
        }
    }

    static async savePrescriptionDetail(prescriptionDetail, medicineDetail, doctorId) {
        try {
            let prescription = '';
            let generalPrescriptionDetail = {};
            // never trust a client supplied unique number, it is generated below
            delete prescriptionDetail.prescriptionUniqueId;
            if(prescriptionDetail.callId && prescriptionDetail.appointmentId){
                const query = `
                SELECT
                    ccl.appointmentId
                FROM
                    connect_call_log ccl
                WHERE
                    ccl.call_id = :callId
                `;

                const [result] = await sequelizeDB1.query(query, {
                    replacements: { callId: prescriptionDetail.callId },
                    type: QueryTypes.SELECT
                });
                prescriptionDetail.appointmentId = result.appointmentId;
            }
            // a doctor can only write the prescription of its own appointment for that appointment's patient
            if (doctorId && prescriptionDetail.appointmentId) {
                const appointment = await Appointment.findOne({ where: { id: prescriptionDetail.appointmentId } });
                // if (appointment && (appointment.doctorId != doctorId || appointment.patientId != prescriptionDetail.patientId)) {
                // the appointment must exist and be this doctor's, the patient always comes from the appointment
                if (!appointment || appointment.doctorId != doctorId) {
                    return false;
                }
                prescriptionDetail.patientId = appointment.patientId;
            } else if (doctorId && Number(prescriptionDetail.patientId) !== 0) {
                // without an appointment the doctor must be linked to the patient (the call, waiting room or care team),
                // patientId 0 is the general prescription of a patient that is not registered, it is not linked to anyone
                const linked = await this.isDoctorLinkedToPatient(
                    { id: doctorId, email: prescriptionDetail.doctorEmail },
                    prescriptionDetail.patientId,
                    prescriptionDetail.callId || null
                );
                if (!linked) {
                    return false;
                }
            }
            if(prescriptionDetail.callId && prescriptionDetail.appointmentId){
                await Appointment.update(
                    { callId: prescriptionDetail.callId },
                    {
                        where: {
                            id: prescriptionDetail.appointmentId
                        }
                    }
                );   
            }
            if (prescriptionDetail.patientId !== 0 && prescriptionDetail.appointmentId !== 0) {
                // When patientId and appointmentId are available
                const existingWhere = {
                    patientId: prescriptionDetail.patientId,
                    appointmentId: prescriptionDetail.appointmentId,
                };
                // without an appointment only this doctor's own row is updated, another doctor's row gets a new one instead
                if (!prescriptionDetail.appointmentId) {
                    existingWhere.doctorEmail = prescriptionDetail.doctorEmail || '';
                }
                const existingPrescription = await PatientPrescriptionDetails.findOne({
                    where: existingWhere,
                });
    
                if (existingPrescription) {
                    // Update existing record
                    await existingPrescription.update(prescriptionDetail);
                    prescription = existingPrescription;
                } else {
                    // Create new record
                    prescription = await PatientPrescriptionDetails.create(prescriptionDetail);
                }
                //Generate prescriptionUniqueId
                const prescriptionUniqueId = Math.floor(10000 + Math.random() * 90000);
                await PatientPrescriptionDetails.update(
                    { prescriptionUniqueId: prescriptionUniqueId },
                    {
                        where: {
                            id: prescription.id
                        }
                    }
                );    
            } else {
                // When appointmentId is not available
                prescription = await PatientPrescriptionDetails.create(prescriptionDetail);
                //Generate prescriptionUniqueId
                const prescriptionUniqueId = Math.floor(10000 + Math.random() * 90000);
                await PatientPrescriptionDetails.update(
                    { prescriptionUniqueId: prescriptionUniqueId },
                    {
                        where: {
                            id: prescription.id
                        }
                    }
                );    
                if (prescriptionDetail.patientId === 0) {
                    // Prepare generalPrescriptionDetail using prescriptionDetail data
                    generalPrescriptionDetail = {
                        name: prescriptionDetail.patientName,
                        email: prescriptionDetail.patientEmail,
                        phone: prescriptionDetail.phone,
                        age: prescriptionDetail.age,
                        gender: prescriptionDetail.gender,
                        height: prescriptionDetail.height,
                        weight: prescriptionDetail.weight,
                        location: prescriptionDetail.location,
                        prescriptionId: prescription.id, // Set the newly created prescription id
                        isActive: true,
                        emailSent: 'sent'
                    };
                    
                    // Create new general prescription record
                    await PatientGeneralPrescription.create(generalPrescriptionDetail);
                }
            }
        
            // Ensure medicineDetail has the prescriptionId
            if (prescription.id && Array.isArray(medicineDetail) && medicineDetail.length > 0) {
                const updatedMedicineDetail = medicineDetail.map(item => ({
                    ...item,
                    prescriptionId: prescription.id
                }));
    
                // Save the prescription medications
                await this.savePrescriptionMedication(prescription, updatedMedicineDetail);
            }
            // if(prescriptionDetail.appointmentId){
            //     await Appointment.update(
            //         { status: 2 },
            //         {
            //             where: {
            //                 id: prescriptionDetail.appointmentId
            //             }
            //         }
            //     );   
            // }
            return prescription;
        } catch (error) {
            throw new Error("Error while updating or creating prescription details");
        }
    }    

    static async savePrescriptionMedication(prescription, medicineDetail) {
        try {
            if (prescription.id) {    
                // Check if record exists
                const existingMedicines = await MedicinePrescribed.findAll({
                    where: {
                        prescriptionId: prescription.id
                    },
                });

                // Delete existing records if found
                if (existingMedicines.length > 0) {
                    await MedicinePrescribed.destroy({
                        where: {
                            prescriptionId: prescription.id
                        },
                    });
                }
    
                // Create new records in bulk
                await MedicinePrescribed.bulkCreate(medicineDetail);
                return true;
            }
            throw new Error("Error while updating or creating prescription medication");
        } catch (error) {
            throw new Error("Error while updating or creating prescription medication");
        }
    }    
    
    static async savePrescription(pdfLink, prescriptionDetail) {
        try {
            const data = {
                "prescription_json" : prescriptionDetail,
                "prescriptionURL" : pdfLink,
                "prescriptionId" : prescriptionDetail.prescriptionUniqueId,
                "doctor_id" : prescriptionDetail.doctor.id,
                "appointmentId" : prescriptionDetail.appointmentId
            };
            // Create new records in bulk
            await Prescription.create(data);
            let folderExists;
            if(prescriptionDetail.patientId != 0){
                folderExists = await PatientFolder.findOne({ where: { folderName : "Prescriptions", patientId: prescriptionDetail.patientId } });
                if(!folderExists){
                    const patientFolder = {
                        "patientId" : prescriptionDetail.patientId,
                        "folderName" : 'Prescriptions',
                        "folderType" : 1
                    };
                    folderExists = await PatientFolder.create(patientFolder);
                }
                const doctorid =  prescriptionDetail.doctor.id;
                const doctorDetails = await Doctor.findOne({ where: { id: doctorid } });
                if(doctorDetails){
                    const patientFile = {
                        "patientId" : prescriptionDetail.patientId,
                        "folderId" : folderExists.id,
                        "fileName" : `${doctorDetails.name}_${new Date().toISOString().split('T')[0]}`,
                        "fileType" : 1,
                        "fileUrl" : pdfLink,
                        "status" : 1
                    };
                    await PatientFile.create(patientFile);   
                }
            }
            return true;
        } catch (error) {
            throw new Error("Error while saving prescription");
        }
    }  

    static async getMedicineDetails(patientId, appointmentId) {
        try {
            // Fetch all records exists
            const existingMedicines = await MedicinePrescribed.findAll({
                where: {
                    patientId: patientId,
                    appointmentId: appointmentId,
                },
            });
            return existingMedicines;
        } catch (error) {
            throw new Error("Error while getting prescription medication");
        }
    }

    static async getPrescriptionDetail(cid) {
        try {
            // Fetch all records exists
            try {
                const [results] = await sequelizeDB1.query(
                    `SELECT doctor_instruction
                     FROM patient_record
                     WHERE id = :cid`,
                    {
                        replacements: { cid },
                        type: sequelizeDB1.QueryTypes.SELECT
                    }
                );                
                return results;
            } catch (error) {
                console.error('Error fetching prescription details:', error);
                throw error;
            }
        } catch (error) {
            throw new Error("Error while getting prescription medication");
        }
    }

    static async getPrescriptionData(prescriptionId) {
        try {
            // Fetch the prescription data
            const query = `
            SELECT
                ppd.id,
                ppd.previousHistory,
                ppd.diagnosis,
                ppd.labFindings,
                ppd.suggestedInvestigations,
                ppd.specialInstructions,
                ppd.chiefComplaints,
                ppd.patientId,
                ppd.appointmentId,
                ppd.signature,
                ppd.doctorEmail,
                ppd.patientEmail,
                ppd.prescriptionUniqueId
            FROM
                patientPrescriptionDetails AS ppd
            WHERE
                ppd.id = :prescriptionId;
            `;
        
            const prescriptionData = await sequelizeDB1.query(query, {
            replacements: { prescriptionId },
            type: QueryTypes.SELECT
            });
        
            if (prescriptionData.length === 0) {
            throw new Error('Prescription not found');
            }
        
            const prescriptionDetails = prescriptionData[0];
            const patientId = prescriptionDetails.patientId;
            const doctorEmail = prescriptionDetails.doctorEmail;
        
            // Determine the source of patient data
            let patientData = {};
            if (patientId === 0 || patientId === null) {
            // Fetch patient details from PatientGeneralPrescription
            patientData = await sequelizeDB1.query(`
                SELECT
                name,
                email,
                phone,
                age,
                gender,
                height,
                weight,
                location
                FROM
                patientGeneralPrescription
                WHERE
                prescriptionId = :prescriptionId
            `, {
                replacements: { prescriptionId },
                type: QueryTypes.SELECT
            });
            } else {
            // Fetch patient details from Patient table
            patientData = await sequelizeDB1.query(`
            SELECT
                p.first_name AS name,
                p.email,
                p.phone,
                pd.age,
                p.gender,
                p.address1 AS location
            FROM
                patient p
            JOIN
                patientDetails pd ON p.id = pd.patientId
            WHERE
                p.id = :patientId;
        
            `, {
                replacements: { patientId },
                type: QueryTypes.SELECT
            });
            }
        
            // Fetch doctor details
            const doctorData = await sequelizeDB1.query(`
            SELECT
                id,
                name,
                email,
                speciality,
                reg_no
            FROM
                doctor
            WHERE
                email = :doctorEmail
            `, {
            replacements: { doctorEmail },
            type: QueryTypes.SELECT
            });
        
            const medicineQuery = `
            SELECT
                mp.id AS medicineId,
                mp.medicineName,
                mp.frequency,
                mp.duration,
                mp.drugForm,
                mp.strength,
                mp.instructions
            FROM
                medicinePrescribed AS mp
            WHERE
                mp.prescriptionId = :prescriptionId;
            `;
        
            const medicinesData = await sequelizeDB1.query(medicineQuery, {
            replacements: { prescriptionId },
            type: QueryTypes.SELECT
            });

            // Structure the response data
            const structuredData = {
            details: {
                ...prescriptionDetails,
                patient: patientData[0] || {},
                doctor: doctorData[0] || {}
            },
            medicines: medicinesData.map(item => ({
                medicineId: item.medicineId,
                medicineName: item.medicineName,
                frequency: item.frequency,
                duration: item.duration,
                drugForm: item.drugForm,
                strength: item.strength,
                instructions: item.instructions
            })).filter(item => item.medicineId) // Filter out any null values
            };
        
            return structuredData;
        } catch (error) {
            console.error('Error fetching prescription data:', error);
            throw error;
        }
    }      

    static async updateProfile(data) {
        let response={};
        // only the call-now health fields can be changed here, never patientId/notes/profile fields
        const updateData = {};
        ['medications', 'medical_allergies', 'health_problems', 'symptoms'].forEach(key => {
            if (data[key] !== undefined) updateData[key] = data[key];
        });
        await PatientDetail.update(updateData, { where: { patientId : data.patientId } });
        const patientDetail = await PatientDetail.findOne({ where: { patientId: data.patientId } });
        if (patientDetail) {
            response = {
                "medications" : patientDetail.medications,
                "health_problems" : patientDetail.health_problems,
                "allergies" : patientDetail.medical_allergies,
                "symptoms" : patientDetail.symptoms
            };
        }
        return response;
    }

    static async getAllPatients(search, filter,careCompanyIds) {  
        let query = `
            SELECT 
                p.id AS patientId,
                p.uniquePatientId,
                CONCAT(p.first_name, ' ', p.last_name) AS patientName,
                p.phone,
                wc.company_name AS companyName,
                cp.packageName,
                pd.profile_image AS profilePic
            FROM 
                patient p
            JOIN 
                connectedCompaniesPatient ccp ON p.id = ccp.patientId
            JOIN 
                worksman_company_list wc ON ccp.companyId = wc.id
            JOIN 
                patientDetails pd ON p.id = pd.patientId
            LEFT JOIN 
                carePlans cp ON ccp.companyId = cp.companyId
            WHERE 
                p.isProfileCompleted = 1
                AND ccp.connectionType = 1
                AND ccp.status = 1
                AND ccp.isActive = true
               AND p.employer_id IN (:careCompanyIds) 
        `;
    
        // Add package filter if provided
        if (filter) {
            query += ` AND cp.id = :filter`;
        }
    
        // Add search conditions if provided
        if (search) {
            query += ` AND (
                p.uniquePatientId LIKE :search OR
                CONCAT(p.first_name, ' ', p.last_name) LIKE :search OR
                wc.company_name LIKE :search OR
                cp.packageName LIKE :search
            )`;
        }
        query += `GROUP BY p.id,p.uniquePatientId, p.phone, cp.packageName,companyName,profilePic`;
        const replacements = { careCompanyIds };
    
        if (filter) {
            replacements.filter = filter;
        }
    
        if (search) {
            replacements.search = `%${search}%`;
        }
       
        const userDetails = await sequelizeDB1.query(query, {
            type: QueryTypes.SELECT,
            replacements,
        });
    
        return userDetails;
    }    

    static async getMyPatients(search, filter,careCompanyIds) {  
        let query = `
            SELECT 
                p.id AS patientId,
                p.uniquePatientId,
                CONCAT(p.first_name, ' ', p.last_name) AS patientName,
                p.phone,
                wc.company_name AS companyName,
                cp.packageName,
                pd.profile_image AS profilePic
            FROM 
                patient p
            JOIN 
                connectedCompaniesPatient ccp ON p.id = ccp.patientId
            JOIN 
                worksman_company_list wc ON ccp.companyId = wc.id
            JOIN 
                patientDetails pd ON p.id = pd.patientId
            LEFT JOIN 
                carePlans cp ON ccp.companyId = cp.companyId
            WHERE 
                p.isProfileCompleted = 1
                AND ccp.status = 1
                AND ccp.isActive = true
                AND p.employer_id IN (:careCompanyIds)
        `;
    
        // Add package filter if provided
        if (filter) {
            query += ` AND cp.id = :filter`;
        }
    
        // Add search conditions if provided
        if (search) {
            query += ` AND (
                p.uniquePatientId LIKE :search OR
                CONCAT(p.first_name, ' ', p.last_name) LIKE :search OR
                wc.company_name LIKE :search OR
                cp.packageName LIKE :search
            )`;
        }
     query += `GROUP BY p.id,p.uniquePatientId, p.phone, cp.packageName,companyName,profilePic`;
        const replacements = { careCompanyIds };
    
        if (filter) {
            replacements.filter = filter;
        }
    
        if (search) {
            replacements.search = `%${search}%`;
        }
    
        const userDetails = await sequelizeDB1.query(query, {
            type: QueryTypes.SELECT,
            replacements,
        });
    
        return userDetails;
    }

    static async getPatientCount(careCompanyIds) {  
        let query = `
          SELECT 
            COUNT(*) AS totalPatients
          FROM 
            patient p
          JOIN 
            connectedCompaniesPatient ccp ON p.id = ccp.patientId
          WHERE 
            p.isProfileCompleted = 1
            AND ccp.connectionType = 1
            AND ccp.status = 1
            AND ccp.isActive = true
            AND p.employer_id IN (:careCompanyIds)
        `;
    
        const result = await sequelizeDB1.query(query, {
            type: QueryTypes.SELECT,
            replacements: { careCompanyIds },
        });
    
        // Since COUNT(*) returns a single row, we can return the count directly
        return result[0]?.totalPatients || 0;
    }

    static async getMyPatientCount(careCompanyIds) {  
        let query = `
          SELECT 
            COUNT(*) AS totalPatients
          FROM 
            patient p
          JOIN 
            connectedCompaniesPatient ccp ON p.id = ccp.patientId
          WHERE 
            p.isProfileCompleted = 1
            AND ccp.status = 1
            AND ccp.isActive = true
            AND p.employer_id IN (:careCompanyIds)
        `;
    
        const result = await sequelizeDB1.query(query, {
            type: QueryTypes.SELECT,
            replacements: { careCompanyIds },
        });
    
        // Since COUNT(*) returns a single row, we can return the count directly
        return result[0]?.totalPatients || 0;
    }

    static async updateNotes(data) {
        let response={};
        await PatientDetail.update({ notes: data.notes }, { where: { patientId : data.patientId } });
        const patientDetail = await PatientDetail.findOne({ where: { patientId: data.patientId } });
        if (patientDetail) {
            response = {
                "notes" : patientDetail.notes
            };
        }
        return response;
    }
    
    static async getPackages() {  

        const packages = await CarePlan.findAll({
            where: {
                isActive: true,
                isPaid : true
            },
            attributes : ['id', 'packageName']
        });
        
        return packages;
    }
    // check and create origin company
    static async createOrCheckEmployee(company_name, company_address, parent_id){
       // Step 1: Check if company exists      
        const query = `
        SELECT 
            id 
        FROM 
            worksman_company_list wl         
        WHERE 
            wl.active = 1 AND wl.company_name = :company_name
        `;
        const replacements = { company_name };
        // if(parent_id != 0){
        //     query += ' AND parent_id = :parent_id';
        //     replacements.parent_id = parent_id;
        // }       
        const result = await sequelizeDB1.query(query, {
        type: QueryTypes.SELECT,
        replacements
        });     
        // Step 2: If not found, insert new company
        if (result.length === 0) {
            const insertQuery = `
                INSERT INTO 
                worksman_company_list
                (company_name, parent_id,company_address)
                VALUES
                (:company_name, :parent_id, :company_address)
            `;

            const insertReplacements = {
                company_name,
                company_address,
                parent_id
            };

           const [insertResult] = await sequelizeDB1.query(insertQuery, {
                type: QueryTypes.INSERT,
                replacements: insertReplacements
            });
            
            return insertResult;
        }
        return result[0].id;
    }
    // static compay
    static async createOrCheckPatient(employee_name,email,employee_mobile,company_id,uuid,hash_password,company_name,company_address,befor_email_valid,validate_token){
        //check email and mobile for the patient       
        const user = await Patient.findOne({ where: { email } });
        const patientEmail = email;
        const connectedUser = await ConnectedCompaniesPatient.findOne({ where: { patientEmail } });
       // console.log(user);
        const role = 1;   
        if (user && connectedUser) {
            return 1;
        }else{

            const uniqueId = Math.floor(100000 + Math.random() * 900000).toString();

            if(befor_email_valid == 0){
                        const insertQuery = `INSERT INTO 
                                connectedCompaniesPatient
                            SET 
                                connectionType = 1,
                                companyId = :company_id,
                                patientEmail = :email,
                                mobile_no = :employee_mobile,
                                first_name = :employee_name,
                                password = :hash_password,
                                uniquePatientId = :uniqueId,
                                status = 1,
                                isActive = 1
                            `;

                        const insertReplacements = {
                            company_id,
                            email,
                            employee_mobile,
                            employee_name,
                            hash_password,
                            uniqueId
                    
                        };

                        const [insertResult] = await sequelizeDB1.query(insertQuery, {
                                type: QueryTypes.INSERT,
                                replacements: insertReplacements
                            });  
            
                        // inser patient
                        const query = `INSERT INTO 
                                            patient
                                        SET 
                                            uuid = :uuid,                             
                                            companyId = :company_id,
                                            email = :email,
                                            phone  = :employee_mobile,
                                            first_name = :employee_name,
                                            role = 'Patient',                             
                                            password = :hash_password,
                                            signup_company_name = :company_name,
                                            signup_company_address = :company_address,
                                            employer_id = :company_id,
                                            uniquePatientId = :uniqueId
                                        `;

                            const replacements = {
                                company_id,
                                email,
                                employee_mobile,
                                employee_name,
                                uuid,
                                hash_password,
                                company_name,
                                company_address,
                                uniqueId
                            };

                        const [lastId] = await sequelizeDB1.query(query, {
                                type: QueryTypes.INSERT,
                                replacements: replacements
                            }); 
                //update connected patient
                if(lastId){
                    const queryUpdate = `UPDATE  
                                    connectedCompaniesPatient
                                SET 
                                    patientId = :lastId
                                WHERE
                                    companyId=:company_id
                                AND
                                    patientEmail = :email       
                                AND 
                                    mobile_no=:employee_mobile 
                                `;

                        const replacementsUpdate = {
                            company_id,
                            email,
                            employee_mobile,
                            lastId
                        
                        };
                    const [update] = await sequelizeDB1.query(queryUpdate, {
                        type: QueryTypes.UPDATE,
                        replacements: replacementsUpdate
                    }); 
                }
                const patient =[];
                return lastId;
            }else{
                // inser data in temporary table

                  const query = `INSERT INTO 
                                            patient_before_email_valid
                                        SET 
                                            uuid = :uuid,                             
                                            companyId = :company_id,
                                            email = :email,
                                            employee_mobile  = :employee_mobile,
                                            first_name = :employee_name, 
                                            password = :hash_password,
                                            company_name = :company_name,
                                            company_address = :company_address,
                                            status = 0,
                                            validate_token = :validate_token
                                        `;

                            const replacements = {
                                company_id,
                                email,
                                employee_mobile,
                                employee_name,
                                uuid,
                                hash_password,
                                company_name,
                                company_address,
                                validate_token
                            };

                        const [lastId] = await sequelizeDB1.query(query, {
                                type: QueryTypes.INSERT,
                                replacements: replacements
                            }); 

                const patient =[];
                return lastId;
            }
        }      
      
    }
   
    // get company details by employer id
    static async getCompanyDetails(employer_id){
        // Step 1: Check if company exists      
        const query = `
        SELECT 
            * 
        FROM 
            worksman_company_list wl         
        WHERE 
            wl.active = 1 AND wl.employer_id = :employer_id
        `;
        const replacements = { employer_id };
        const result = await sequelizeDB1.query(query, {
        type: QueryTypes.SELECT,
        replacements
        });   
        //console.log(result);
        return result;  
    }
    // get child company details by its client id (employer_id) under a given parent company id
    static async getCompanyDetailsByParent(employer_id, parent_id){
        const query = `
        SELECT
            *
        FROM
            worksman_company_list wl
        WHERE
            wl.active = 1 AND wl.employer_id = :employer_id AND wl.parent_id = :parent_id
        `;
        const replacements = { employer_id, parent_id: String(parent_id) };
        const result = await sequelizeDB1.query(query, {
        type: QueryTypes.SELECT,
        replacements
        });
        return result;
    }
    // random 6 digit employer_id that is not used by any company yet
    static async generateUniqueEmployerId(transaction){
        for (let attempt = 0; attempt < 10; attempt++) {
            const candidate = String(crypto.randomInt(100000, 1000000));
            const exists = await sequelizeDB1.query('SELECT id FROM worksman_company_list WHERE employer_id = :employer_id LIMIT 1', {
                type: QueryTypes.SELECT,
                replacements: { employer_id: candidate },
                transaction
            });
            if (!exists[0]) {
                return candidate;
            }
        }
        throw new Error('Unable to generate a unique 6 digit employer_id');
    }
    // find the child company under the parent company by its client id (employer_id), or by company_name when no client id
    // is sent, it is created when it does not exist yet (employer_id = the client id, or a new generated one)
    // returns { company } or { error } when the client id belongs to a company outside this parent or the name is missing
    static async findOrCreateChildCompany(parent_id, client_id, company_name){
        const name = company_name ? String(company_name).trim() : '';

        return sequelizeDB1.transaction(async (transaction) => {
            // lock the parent row so two logins for the same new company cannot both create it
            // await sequelizeDB1.query('SELECT id FROM worksman_company_list WHERE id = :parent_id FOR UPDATE', {
            // SELECT * so this still works on a database without the is_profile_complete_required column
            const parentRows = await sequelizeDB1.query('SELECT * FROM worksman_company_list WHERE id = :parent_id FOR UPDATE', {
                type: QueryTypes.SELECT,
                replacements: { parent_id },
                transaction
            });
            // a new child company takes over the parent's is_profile_complete_required = 1
            const isProfileCompleteRequired = parentRows[0] && Number(parentRows[0].is_profile_complete_required) === 1 ? 1 : 0;

            const existing = client_id
                // any company with this employer_id, also inactive ones and the ones of other parents, the id must stay unique
                ? await sequelizeDB1.query('SELECT * FROM worksman_company_list wl WHERE wl.employer_id = :employer_id LIMIT 1', {
                    type: QueryTypes.SELECT,
                    replacements: { employer_id: String(client_id) },
                    transaction
                })
                : await sequelizeDB1.query('SELECT * FROM worksman_company_list wl WHERE wl.active = 1 AND wl.parent_id = :parent_id AND wl.company_name = :company_name LIMIT 1', {
                    type: QueryTypes.SELECT,
                    replacements: { parent_id: String(parent_id), company_name: name },
                    transaction
                });
            if (existing[0]) {
                // a client id of a company outside this parent (or a disabled one) is never taken over
                if (String(existing[0].parent_id) !== String(parent_id) || Number(existing[0].active) !== 1) {
                    return { error: 'client_not_under_parent' };
                }
                // an existing child company also takes over the parent's is_profile_complete_required = 1
                if (isProfileCompleteRequired === 1 && Number(existing[0].is_profile_complete_required) !== 1) {
                    await sequelizeDB1.query('UPDATE worksman_company_list SET is_profile_complete_required = 1 WHERE id = :id', {
                        type: QueryTypes.UPDATE,
                        replacements: { id: existing[0].id },
                        transaction
                    });
                    existing[0].is_profile_complete_required = 1;
                }
                return { company: existing[0] };
            }
            if (!name) {
                return { error: 'company_name_required' };
            }

            const employer_id = client_id ? String(client_id) : await PatientService.generateUniqueEmployerId(transaction);
            const [insertId] = await sequelizeDB1.query(
                // `INSERT INTO worksman_company_list (company_name, employer_id, parent_id, active) VALUES (:company_name, :employer_id, :parent_id, 1)`,
                // the column is only written when the parent has it set to 1, otherwise the column default is kept
                isProfileCompleteRequired === 1
                    ? `INSERT INTO worksman_company_list (company_name, employer_id, parent_id, active, is_profile_complete_required) VALUES (:company_name, :employer_id, :parent_id, 1, 1)`
                    : `INSERT INTO worksman_company_list (company_name, employer_id, parent_id, active) VALUES (:company_name, :employer_id, :parent_id, 1)`,
                {
                    type: QueryTypes.INSERT,
                    replacements: { company_name: name, employer_id, parent_id: String(parent_id) },
                    transaction
                }
            );
            // packages, tests and doctors are not copied from the parent, they are assigned to the new company manually
            const created = await sequelizeDB1.query('SELECT * FROM worksman_company_list WHERE id = :id', {
                type: QueryTypes.SELECT,
                replacements: { id: insertId },
                transaction
            });
            return { company: created[0] };
        });
    }
    // email for a dependant sent without one: member_id (or the patient's uniquePatientId) + first_name @ the patient's email domain
    static buildSsoDependantEmail(patient, dependant) {
        const domain = String(patient.email || '').split('@')[1];
        const memberId = dependant.member_id || patient.uniquePatientId;
        const localPart = `${memberId ?? ''}${dependant.first_name}`.toLowerCase().replace(/[^a-z0-9._-]/g, '');
        return domain && localPart ? `${localPart}@${domain.toLowerCase()}` : null;
    }

    // create the dependants sent by an sso client as family members (parent_id) of the patient, in the patient's company,
    // a dependant whose email already exists is skipped, so the same list can be sent on every login
    // isProfileCompleted = 1 (company has is_profile_complete_required = 1) is set on new and existing dependants
    static async createSsoDependants(patient, dependants, fallbackCompanyId, isProfileCompleted = 0) {
        const companyId = patient.companyId || patient.employer_id || fallbackCompanyId || null;
        const profileCompleted = Number(isProfileCompleted) === 1 ? 1 : 0;
        const createdIds = [];
        for (const dependant of dependants) {
            const first_name = String(dependant.first_name || '').trim();
            if (!first_name) {
                continue; // a dependant cannot be created without a name
            }
            const email = String(dependant.email || '').trim().toLowerCase()
                || PatientService.buildSsoDependantEmail(patient, { ...dependant, first_name });
            if (!email) {
                continue;
            }

            // const existing = await Patient.findOne({ where: { email }, attributes: ['id', 'parent_id', 'companyId', 'employer_id'] });
            const existing = await Patient.findOne({ where: { email }, attributes: ['id', 'parent_id', 'companyId', 'employer_id', 'isProfileCompleted', 'first_name', 'last_name', 'dateofbirth', 'gender', 'phone'] });
            if (existing) {
                // created on an earlier login, or the email belongs to another account which is never taken over
                if (Number(existing.parent_id) !== Number(patient.id)) {
                    console.warn(`sso dependant skipped, email already used by patient ${existing.id}`);
                } else {
                    const changes = {};
                    if (companyId && (Number(existing.companyId) !== Number(companyId) || Number(existing.employer_id) !== Number(companyId))) {
                        Object.assign(changes, { companyId, employer_id: companyId });
                    }
                    if (profileCompleted === 1 && Number(existing.isProfileCompleted) !== 1) {
                        changes.isProfileCompleted = 1;
                    }
                    const last_name = String(dependant.last_name || '').trim();
                    if (first_name) {
                        changes.first_name = first_name;
                    }
                    if (last_name) {
                        changes.last_name = last_name;
                    }
                    if (dependant.date_of_birth) {
                        changes.dateofbirth = dependant.date_of_birth;
                    }
                    if (dependant.gender) {
                        changes.gender = dependant.gender;
                    }
                    if (dependant.mobile_number) {
                        changes.phone = dependant.mobile_number;
                    }
                    if (Object.keys(changes).length) {
                        await existing.update(changes);
                    }
                    if (dependant.member_id) {
                        await PatientService.setPatientMemberId(existing.id, dependant.member_id);
                    }
                }
                continue;
            }

            const created = await Patient.create({
                first_name,
                last_name: String(dependant.last_name || '').trim(),
                email,
                dateofbirth: dependant.date_of_birth || null,
                gender: dependant.gender || null,
                phone: dependant.mobile_number || null,
                parent_id: patient.id,
                companyId,
                employer_id: companyId,
                isProfileCompleted: profileCompleted,
            });
            if (dependant.member_id) {
                await PatientService.setPatientMemberId(created.id, dependant.member_id);
            }
            createdIds.push(created.id);
        }
        return createdIds;
    }
    // store the member_id sent by the sso client on the patient, member_id is not in the Patient model yet so it is
    // written directly and the other patient queries are not affected, nothing is written when it is already the same
    static async setPatientMemberId(patientId, memberId) {
        const member_id = String(memberId ?? '').trim();
        if (!member_id) {
            return;
        }
        await sequelizeDB1.query('UPDATE patient SET member_id = :member_id WHERE id = :id AND (member_id IS NULL OR member_id <> :member_id)', {
            type: QueryTypes.UPDATE,
            replacements: { member_id, id: Number(patientId) }
        });
    }
    // the patient with this member_id and email (used by /sso-deeplink without a login token), null otherwise,
    // member_id is not in the Patient model yet so it is read directly
    static async findMemberOfPatient(email, memberId) {
        const rows = await sequelizeDB1.query(
            'SELECT id FROM patient WHERE member_id = :member_id AND (email = :email) LIMIT 1',
            { type: QueryTypes.SELECT, replacements: { member_id: String(memberId), email: email } }
        );
        return rows[0] ? Patient.findOne({ where: { id: rows[0].id } }) : null;
    }
    static async getFamilyMembersList(patientId) {
        const patient = await Patient.findOne({ where: { id: patientId }, attributes: ['id', 'parent_id'] });
        if (!patient) {
            throw new Error('Patient not found');
        }

        const isDependent = Number(patient.parent_id) > 0;
        const parentId = isDependent ? patient.parent_id : patient.id;

        const query = `
            SELECT
                p.id,
                TRIM(CONCAT(p.first_name, ' ', IFNULL(p.last_name, ''))) AS name,
                p.parent_id,
                pd.profile_image
            FROM patient p
            LEFT JOIN patientDetails pd ON p.id = pd.patientId
            WHERE p.id = :parentId OR p.parent_id = :parentId
            ORDER BY p.parent_id ASC, p.first_name ASC
        `;

        const rows = await sequelizeDB1.query(query, {
            replacements: { parentId },
            type: QueryTypes.SELECT,
        });

        return rows.map(row => {
            let relation;
            if (row.id === patientId) {
                relation = 'Self';
            } else if (Number(row.parent_id) === 0) {
                relation = 'Parent';
            } else {
                relation = 'Dependent';
            }
            return {
                id: row.id,
                name: row.name,
                label: `${row.name} (${relation})`,
                relation,
                profile_image: row.profile_image || null,
            };
        });
    }

    // true when the patient row still carries this member id (member_id is not mapped on the Patient model)
    static async patientHasMemberId(patientId, memberId) {
        if (!patientId || memberId === undefined || memberId === null || String(memberId).trim() === '') return false;
        const rows = await sequelizeDB1.query(
            'SELECT id FROM patient WHERE id = :patient_id AND member_id = :member_id LIMIT 1',
            { type: QueryTypes.SELECT, replacements: { patient_id: patientId, member_id: String(memberId).trim() } }
        );
        return rows.length > 0;
    }
    // true when the api client company is active and the patient belongs to it: the patient's company is that
    // company or one of its child companies, or the patient is connected to it (connectedCompaniesPatient)
    static async isPatientOfClientCompany(patient, clientCompanyId) {
        const companyId = Number(clientCompanyId);
        if (!patient || !companyId) return false;
        const clientCompany = await sequelizeDB1.query(
            'SELECT id FROM worksman_company_list WHERE id = :company_id AND active = 1 LIMIT 1',
            { type: QueryTypes.SELECT, replacements: { company_id: companyId } }
        );
        if (!clientCompany[0]) return false;
        const patientCompanyId = Number(patient.companyId || patient.employer_id) || 0;
        if (patientCompanyId) {
            const ownCompany = await sequelizeDB1.query(
                'SELECT id FROM worksman_company_list WHERE id = :patient_company_id AND (id = :company_id OR parent_id = :company_id) LIMIT 1',
                { type: QueryTypes.SELECT, replacements: { patient_company_id: patientCompanyId, company_id: companyId } }
            );
            if (ownCompany[0]) return true;
        }
        const connected = await ConnectedCompaniesPatient.findOne({ where: { patientEmail: patient.email, companyId } });
        return Boolean(connected);
    }
    // create patient for the sso client login (no email verification, identity is trusted by the client)
    // isProfileCompleted is 1 when the company has is_profile_complete_required = 1
    static async createSsoPatient(first_name, last_name, email, mobile, company_id, uuid, hash_password, isProfileCompleted = 0){
        const uniqueId = Math.floor(100000 + Math.random() * 900000).toString();
        const connectedUser = await ConnectedCompaniesPatient.findOne({ where: { patientEmail : email, companyId : company_id } });

        if(!connectedUser){
            const insertQuery = `INSERT INTO
                    connectedCompaniesPatient
                SET
                    connectionType = 1,
                    companyId = :company_id,
                    patientEmail = :email,
                    mobile_no = :mobile,
                    first_name = :first_name,
                    password = :hash_password,
                    uniquePatientId = :uniqueId,
                    status = 1,
                    isActive = 1
                `;

            const insertReplacements = {
                company_id,
                email,
                mobile,
                first_name,
                hash_password,
                uniqueId
            };

            await sequelizeDB1.query(insertQuery, {
                type: QueryTypes.INSERT,
                replacements: insertReplacements
            });
        }

        // insert patient
        const query = `INSERT INTO
                            patient
                        SET
                            uuid = :uuid,
                            companyId = :company_id,
                            email = :email,
                            phone  = :mobile,
                            first_name = :first_name,
                            last_name = :last_name,
                            role = 'Patient',
                            password = :hash_password,
                            employer_id = :company_id,
                            uniquePatientId = :uniqueId,
                            isProfileCompleted = :isProfileCompleted
                        `;

        const replacements = {
            company_id,
            email,
            mobile,
            first_name,
            last_name,
            uuid,
            hash_password,
            uniqueId : connectedUser ? connectedUser.uniquePatientId : uniqueId,
            isProfileCompleted : Number(isProfileCompleted) === 1 ? 1 : 0
        };

        const [lastId] = await sequelizeDB1.query(query, {
            type: QueryTypes.INSERT,
            replacements: replacements
        });

        // update connected patient with the newly created patient id
        if(lastId){
            const queryUpdate = `UPDATE
                            connectedCompaniesPatient
                        SET
                            patientId = :lastId
                        WHERE
                            companyId=:company_id
                        AND
                            patientEmail = :email
                        `;

            const replacementsUpdate = {
                company_id,
                email,
                lastId
            };

            await sequelizeDB1.query(queryUpdate, {
                type: QueryTypes.UPDATE,
                replacements: replacementsUpdate
            });
        }

        return lastId;
    }
    // get temporary patient details
    static async getTempPatientDetails(id){
          const query = `
            SELECT 
                * 
            FROM 
                patient_before_email_valid tp         
            WHERE 
                tp.id = :id
            AND 
                tp.status = 0
            `;
        const replacements = { id };
        const result = await sequelizeDB1.query(query, {
        type: QueryTypes.SELECT,
        replacements
        });   
        return result;  
    }
    // update status of the temporary user
    static async updateStatusTempPatient(id){
          const query = `
            UPDATE  
               patient_before_email_valid tp
            SET 
                tp.status = 1        
            WHERE 
                tp.id = :id
            `;
        const replacements = { id };
        const result = await sequelizeDB1.query(query, {
        type: QueryTypes.UPDATE,
        replacements
        });   
        return result;
    }  
    
      // assign patient to doctor
    static async assignedDoctorToPatient(doctorId, patientId){
        const query = `INSERT INTO 
                patientCareTeam
            SET 
                patientId = :patientId,                             
                doctorId = :doctorId             
            `;
            const replacements = {
                patientId,
                doctorId               
            };
            const [lastId] = await sequelizeDB1.query(query, {
                type: QueryTypes.INSERT,
                replacements: replacements
            });

    }

    // patient lookup: id, name and email of the active patients of a company, search matches the full name or the email,
    // at most COMPANY_PATIENT_LOOKUP_LIMIT matches so an empty search does not return the whole company
    static async getCompanyPatients(companyId, search) {
        let where = `
            WHERE
                (p.companyId = :companyId OR p.employer_id = :companyId)
                AND p.is_active = 1
        `;
        const replacements = { companyId };
        if (search) {
            where += ` AND (
                CONCAT(p.first_name, ' ', IFNULL(p.last_name, '')) LIKE :search OR
                p.email LIKE :search
            )`;
            // % and _ typed by the user are matched as plain characters
            replacements.search = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
        }

        return sequelizeDB1.query(`
            SELECT
                p.id,
                TRIM(CONCAT(p.first_name, ' ', IFNULL(p.last_name, ''))) AS name,
                p.email,dateofbirth,phone,gender,employee_code
            FROM
                patient p
            ${where}
            ORDER BY p.first_name, p.last_name, p.id
            LIMIT :limit
        `, {
            type: QueryTypes.SELECT,
            replacements: { ...replacements, limit: COMPANY_PATIENT_LOOKUP_LIMIT }
        });
    }

    // true when the patient is an active patient of the company (same rule as getCompanyPatients)
    static async isCompanyPatient(companyId, patientId) {
        const [row] = await sequelizeDB1.query(
            'SELECT p.id FROM patient p WHERE p.id = :patientId AND (p.companyId = :companyId OR p.employer_id = :companyId) AND p.is_active = 1 LIMIT 1',
            { replacements: { companyId, patientId }, type: QueryTypes.SELECT }
        );
        return !!row;
    }

    // create a patient of a company for the ohc backend, same rows as the sso login (patient + connectedCompaniesPatient login row),
    // returns { patient } or { error: 'company_not_found' | 'email_exists', patientId }
    static async updateOhcPatient(patientId, { company_id, phone, date_of_birth, gender, first_name, last_name }) {
        const updates = {};
        if (phone !== undefined) updates.phone = phone;
        if (date_of_birth !== undefined) updates.dateofbirth = date_of_birth;
        if (gender !== undefined) updates.gender = gender;
        if (first_name !== undefined) updates.first_name = first_name;
        if (last_name !== undefined) updates.last_name = last_name;
        if (company_id !== undefined) {
            updates.companyId = company_id;
            updates.employer_id = company_id;
        }

        if (Object.keys(updates).length > 0) {
            await Patient.update(updates, { where: { id: patientId } });
        }

        const patient = await Patient.findOne({ where: { id: patientId }, attributes: ['id', 'uniquePatientId', 'email', 'first_name', 'last_name', 'companyId'] });
        return { patient };
    }

    static async createOhcPatient({ company_id, email, phone, date_of_birth, gender, first_name, last_name }) {
        const [company] = await sequelizeDB1.query(
            'SELECT id FROM worksman_company_list WHERE id = :company_id AND active = 1 LIMIT 1',
            { replacements: { company_id }, type: QueryTypes.SELECT }
        );
        if (!company) {
            return { error: 'company_not_found' };
        }

        const existing = await Patient.findOne({ where: { email }, attributes: ['id'] });
        if (existing) {
            return { error: 'email_exists', patientId: existing.id };
        }

        const tempPassword = crypto.randomBytes(4).toString('hex');
        const hash_password = crypto.createHash('md5').update(tempPassword).digest('hex');
        const uniquePatientId = String(crypto.randomInt(100000, 1000000));

        const transaction = await sequelizeDB1.transaction();
        try {
            const [patientId] = await sequelizeDB1.query(`
                INSERT INTO patient SET
                    uuid = :uuid,
                    companyId = :company_id,
                    employer_id = :company_id,
                    email = :email,
                    phone = :phone,
                    first_name = :first_name,
                    last_name = :last_name,
                    dateofbirth = :date_of_birth,
                    gender = :gender,
                    role = 'Patient',
                    password = :hash_password,
                    uniquePatientId = :uniquePatientId
            `, {
                type: QueryTypes.INSERT,
                replacements: { uuid: crypto.randomUUID(), company_id, email, phone, first_name, last_name, date_of_birth, gender, hash_password, uniquePatientId },
                transaction
            });

            await sequelizeDB1.query(`
                INSERT INTO connectedCompaniesPatient SET
                    connectionType = 1,
                    companyId = :company_id,
                    patientId = :patientId,
                    patientEmail = :email,
                    mobile_no = :phone,
                    first_name = :first_name,
                    password = :hash_password,
                    uniquePatientId = :uniquePatientId,
                    status = 1,
                    isActive = 1
            `, {
                type: QueryTypes.INSERT,
                replacements: { company_id, patientId, email, phone, first_name, hash_password, uniquePatientId },
                transaction
            });

            await transaction.commit();
            return { patient: { id: patientId, uniquePatientId, email, first_name, last_name, companyId: company.id }, tempPassword };
        } catch (error) {
            await transaction.rollback();
            // the same email created by a parallel request, patient.email is unique
            if (error.name === 'SequelizeUniqueConstraintError' || (error.original && error.original.code === 'ER_DUP_ENTRY')) {
                return { error: 'email_exists' };
            }
            throw error;
        }
    }
}

module.exports = PatientService;
