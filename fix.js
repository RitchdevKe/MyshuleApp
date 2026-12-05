const fs = require('fs');
let content = fs.readFileSync('src/app/dashboard/timetable/TimetableClient.tsx', 'utf8');

const start_marker = 'const SUBJECTS = [';
const end_marker = 'const SCHEDULE = buildSchedule();';

const start_idx = content.indexOf(start_marker);
const end_idx = content.indexOf(end_marker) + end_marker.length;

if (start_idx === -1 || end_idx < end_marker.length) {
    console.log("Could not find markers!");
    process.exit(1);
}

const new_code = `
let SUBJECTS: any[] = [];
let TEACHERS: any[] = [];
let CLASSES: any[] = [];
let ROOMS: any[] = [];
let SCHEDULE: any[][][] = [];
`;

content = content.substring(0, start_idx) + new_code.trim() + content.substring(end_idx);

const old_client_start = 'export default function TimetableClient({ initialData }: { initialData: any }) {';
const new_client_start = `export default function TimetableClient({ initialData }: { initialData: any }) {
  if (SUBJECTS.length === 0) {
    SUBJECTS = initialData.SUBJECTS;
    TEACHERS = initialData.TEACHERS;
    CLASSES = initialData.CLASSES;
    ROOMS = initialData.ROOMS;
    SCHEDULE = initialData.SCHEDULE;
  }`;

content = content.replace(old_client_start, new_client_start);

fs.writeFileSync('src/app/dashboard/timetable/TimetableClient.tsx', content);
console.log('Done');
