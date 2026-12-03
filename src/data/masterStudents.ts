import type { SemesterId, Student, StudentSection } from '../types/academic.ts';

interface RawStudentSeed {
  serialNo: number;
  usn: string;
  name: string;
  section: StudentSection;
  sourceNote?: string;
}

const RAW_D_SECTION_STUDENTS: RawStudentSeed[] = [
  // Batch 1 – Students 1–30 (AI&DS)
  { serialNo: 1, usn: '1SP25AD001', name: 'A DEEPHARE', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 2, usn: '1SP25AD002', name: 'AAVANI K P', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 3, usn: '1SP25AD003', name: 'ABHI PRASANNAN', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 4, usn: '1SP25AD004', name: 'ADITYA MATH', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 5, usn: '1SP25AD005', name: 'ADNAN SIYAD', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 6, usn: '1SP25AD006', name: 'AJAY V', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 7, usn: '1SP25AD007', name: 'ALAGANAHALLY G MANOJ', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 8, usn: '1SP25AD008', name: 'AMULYA.M', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 9, usn: '1SP25AD009', name: 'ANANYA.M', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 10, usn: '1SP25AD010', name: 'APOORVAN.S', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 11, usn: '1SP25AD011', name: 'B.HARSHITH SAI', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 12, usn: '1SP25AD012', name: 'BHUMIKA B K', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 13, usn: '1SP25AD013', name: 'DARSHAN N', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 14, usn: '1SP25AD014', name: 'DHANUSH C N', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 15, usn: '1SP25AD015', name: 'DHARSHAN G S', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 16, usn: '1SP25AD016', name: 'FATHIMUZ-ZAHARA', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 17, usn: '1SP25AD017', name: 'FILISHA R', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 18, usn: '1SP25AD018', name: 'G DIVYA', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 19, usn: '1SP25AD019', name: 'G SAHANA', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 20, usn: '1SP25AD020', name: 'GAGAN N', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 21, usn: '1SP25AD021', name: 'GANGADHARA B N', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 22, usn: '1SP25AD022', name: 'GANGASANI LATISH REDDY', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 23, usn: '1SP25AD023', name: 'H.SHIVAMURTHY', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 24, usn: '1SP25AD024', name: 'HARSHA VARDHAN P', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 25, usn: '1SP25AD025', name: 'HASMITHA k', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 26, usn: '1SP25AD026', name: 'ISHWARYA H N', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 27, usn: '1SP25AD027', name: 'JEEVITHA B S', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 28, usn: '1SP25AD028', name: 'K SRIRAM RAJU', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 29, usn: '1SP25AD029', name: 'K THANMAI LAKSHMI', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  { serialNo: 30, usn: '1SP25AD030', name: 'KARTHIK', section: 'Batch 1', sourceNote: 'Branch: AI&DS' },
  // Batch 2 – Students 31–60 (AI&DS)
  { serialNo: 31, usn: '1SP25AD031', name: 'KAUSTUBH CHOWDRY T', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 32, usn: '1SP25AD032', name: 'KEERTHAN M L', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 33, usn: '1SP25AD033', name: 'KHUSHI SHUKLA', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 34, usn: '1SP25AD034', name: 'KISHANRAJ C', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 35, usn: '1SP25AD035', name: 'LOHITH.M', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 36, usn: '1SP25AD036', name: 'MEGHANA V', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 37, usn: '1SP25AD037', name: 'MOHAMMED SIRQAZI', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 38, usn: '1SP25AD038', name: 'MOHAMMED TAHIR', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 39, usn: '1SP25AD039', name: 'MONIKA.D', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 40, usn: '1SP25AD040', name: 'NANDITHA SHAHAPUR', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 41, usn: '1SP25AD041', name: 'NITIN NAVIN KUMAR', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 42, usn: '1SP25AD042', name: 'P.AISHWARYA', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 43, usn: '1SP25AD043', name: 'PASUPULATI JAHNAVI', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 44, usn: '1SP25AD044', name: 'PRAJWAL.J', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 45, usn: '1SP25AD045', name: 'PRAJWAL.M', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 46, usn: '1SP25AD046', name: 'PRIYANKA', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 47, usn: '1SP25AD047', name: 'RANJITHA', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 48, usn: '1SP25AD048', name: 'RANJITHA.G', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 49, usn: '1SP25AD049', name: 'RASHMI BASAVRAJ TAVARAGI', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 50, usn: '1SP25AD050', name: 'ROSHIN S', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 51, usn: '1SP25AD051', name: 'SACHIN SURESH KULKARNI', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 52, usn: '1SP25AD052', name: 'SATISH LAKKAPPA NAIK', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 53, usn: '1SP25AD053', name: 'SHADANA G', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 54, usn: '1SP25AD054', name: 'SIDDAMMA E', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 55, usn: '1SP25AD055', name: 'SIRISHA H V', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 56, usn: '1SP25AD056', name: 'SUPRIYA S', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 57, usn: '1SP25AD057', name: 'TANISH M', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 58, usn: '1SP25AD058', name: 'VARSHITH GOWDA T', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 59, usn: '1SP25AD059', name: 'VIJAYALAKSHMI S', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
  { serialNo: 60, usn: '1SP25AD060', name: 'YANNABATHULA RITHEESH', section: 'Batch 2', sourceNote: 'Branch: AI&DS' },
];

// VII Semester – 2026-27 (ODD) – Department of Artificial Intelligence & Data Science (26 Students)
const RAW_SEM7_STUDENTS: RawStudentSeed[] = [
  { serialNo: 1, usn: '1SP23AD001', name: 'AKSHAY.S.GEORGE', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 2, usn: '1SP23AD003', name: 'ANJANA B P', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 3, usn: '1SP23AD004', name: 'ASHITHA K', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 4, usn: '1SP23AD005', name: 'BHANUSHREE C V', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 5, usn: '1SP23AD006', name: 'BITRAGUNTA KARTHAYAYINI', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 6, usn: '1SP23AD008', name: 'DEEPTHI K S', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 7, usn: '1SP23AD009', name: 'G VISHNU PRIYA', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 8, usn: '1SP23AD010', name: 'HANI ABDUL MAJEED', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 9, usn: '1SP23AD011', name: 'K M CHARANYA', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 10, usn: '1SP23AD012', name: 'KARTHIK KASAYAP K S', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 11, usn: '1SP23AD014', name: 'KIRAN', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 12, usn: '1SP23AD015', name: 'LIKITHA S', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 13, usn: '1SP23AD016', name: 'NANDAN S', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 14, usn: '1SP23AD017', name: 'NAVANEETH B', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 15, usn: '1SP23AD018', name: 'NAVYASHREE V', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 16, usn: '1SP23AD020', name: 'PRATHAM CS', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 17, usn: '1SP23AD021', name: 'RAKSHITHA H R', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 18, usn: '1SP23AD022', name: 'RENA FATHIMA F M', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 19, usn: '1SP23AD023', name: 'ROHINI N', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 20, usn: '1SP23AD024', name: 'ROHIT R', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 21, usn: '1SP23AD026', name: 'SANJANA K.M', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 22, usn: '1SP23AD027', name: 'SHREYAS S', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 23, usn: '1SP23AD029', name: 'SRUSHTI SHIVANANDA', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 24, usn: '1SP23AD030', name: 'SUHAS GOWDA B R', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 25, usn: '1SP23AD031', name: 'SWETHA P', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
  { serialNo: 26, usn: '1SP23AD032', name: 'ANJITH KJ', section: 'Batch 1', sourceNote: '7th Sem · Branch: AI&DS' },
];

export function resolveStudentSemesterId(
  stu: Pick<Student, 'id' | 'usn' | 'semesterId' | 'sourceNote'>
): SemesterId {
  if (stu.semesterId === 'SEM7' || stu.semesterId === 'SEM3') {
    return stu.semesterId;
  }
  if (
    stu.id.startsWith('sem7_') ||
    (stu.sourceNote || '').includes('7th Sem') ||
    (stu.usn || '').toUpperCase().startsWith('1SP23AD')
  ) {
    return 'SEM7';
  }
  return 'SEM3';
}

export function buildMasterStudentSeeds(timestamp: string): Student[] {
  return RAW_D_SECTION_STUDENTS.map((item) => ({
    id: `stu_${String(item.serialNo).padStart(2, '0')}`,
    serialNo: item.serialNo,
    usn: item.usn,
    name: item.name,
    section: item.section,
    semesterId: 'SEM3',
    quota: null,
    contact: null,
    status: 'ACTIVE',
    sourceNote: item.sourceNote ?? null,
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
}

export function buildSem7StudentSeeds(timestamp: string): Student[] {
  return RAW_SEM7_STUDENTS.map((item) => ({
    id: `sem7_stu_${String(item.serialNo).padStart(2, '0')}`,
    serialNo: item.serialNo,
    usn: item.usn,
    name: item.name,
    section: item.section,
    semesterId: 'SEM7',
    quota: null,
    contact: null,
    status: 'ACTIVE',
    sourceNote: item.sourceNote ?? '7th Sem · Branch: AI&DS',
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
}

export function buildAllStudentSeeds(timestamp: string): Student[] {
  return [...buildMasterStudentSeeds(timestamp), ...buildSem7StudentSeeds(timestamp)];
}
