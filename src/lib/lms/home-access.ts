/** A student may open the empty LMS home before enrollment; disabled stays final. */
export function canEnterStudentLmsHome(input: {
  role: 'STUDENT' | 'ADMIN' | 'INSTRUCTOR';
  lmsAccessOverride: 'ENABLED' | 'DISABLED' | null;
}) {
  return input.role === 'STUDENT' && input.lmsAccessOverride !== 'DISABLED';
}
