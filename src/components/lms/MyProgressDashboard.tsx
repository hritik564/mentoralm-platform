import Link from 'next/link';
import type { LearningCourse } from '@/lib/lms/learning';
import type { Assignments } from '@/lib/lms/assignments';
import type { Academics } from '@/lib/lms/academics';
import { lmsHref, learningItemHref } from '@/lib/platform/domains';
import { LmsPageHeader, LmsStatusBadge } from './LmsPrimitives';

type CourseAttendance = Awaited<ReturnType<Academics['attendance']>>;
type AssignmentRows = Awaited<ReturnType<Assignments['list']>>;
type RecentResult = Awaited<ReturnType<Academics['recentResult']>>;

function ProgressCard({
  title,
  value,
  detail,
}: {
  title: string;
  value: string;
  detail: string;
}) {
  return (
    <article className="lms-progress-metric">
      <h3>{title}</h3>
      <strong>{value}</strong>
      <p>{detail}</p>
    </article>
  );
}

export function MyProgressDashboard({
  courses,
  attendance,
  assignments,
  recentResult,
  now = new Date(),
}: {
  courses: LearningCourse[];
  attendance: CourseAttendance;
  assignments: AssignmentRows;
  recentResult: RecentResult;
  now?: Date;
}) {
  const assessments = courses.flatMap((course) =>
    course.sections.flatMap((section) =>
      section.items
        .filter((item) => ['QUIZ', 'ASSESSMENT'].includes(item.type))
        .map((item) => ({ course, section, item })),
    ),
  );
  const availableAssessments = assessments.filter(
    ({ item }) => item.completion?.eligible && !item.completedAt,
  );
  const completedAssessments = assessments.filter(
    ({ item }) => item.completion?.eligible && item.completedAt,
  );
  const pendingAssignments = assignments.filter(
    (item) => item.status === 'NOT_SUBMITTED',
  );
  const overdueAssignments = pendingAssignments.filter(
    (item) => item.dueAt && new Date(item.dueAt).getTime() < now.getTime(),
  );
  const submittedAssignments = assignments.length - pendingAssignments.length;
  const scheduled = courses.flatMap((course) =>
    course.sections.flatMap((section) => section.schedules || []),
  );
  const heldSessions = scheduled.filter(
    (session) => session.status === 'HELD',
  ).length;
  const upcomingSessions = scheduled.filter(
    (session) => session.status === 'SCHEDULED',
  ).length;
  const completedSections = courses
    .flatMap((course) => course.sections)
    .filter(
      (section) =>
        section.progress.requiredItems > 0 &&
        section.progress.completedItems === section.progress.requiredItems,
    ).length;
  const sectionCount = courses.reduce(
    (count, course) => count + course.sections.length,
    0,
  );
  const attendanceDenominator = attendance.total - attendance.excused;
  const needsAttention = [
    ...pendingAssignments.map((assignment) => ({
      key: `assignment:${assignment.id}`,
      label: assignment.title,
      context: `${assignment.course}${assignment.dueAt ? ` · Due ${new Date(assignment.dueAt).toLocaleDateString('en-GB', { timeZone: 'UTC' })}` : ' · No due date'}`,
      href: learningItemHref(assignment.courseId, {
        id: assignment.id,
        type: 'ASSIGNMENT',
      }),
      status: overdueAssignments.some((item) => item.id === assignment.id)
        ? 'Overdue'
        : 'Pending',
    })),
    ...availableAssessments.map(({ course, section, item }) => ({
      key: `assessment:${item.id}`,
      label: item.title,
      context: `${course.title} · ${section.title}`,
      href: learningItemHref(course.id, item),
      status: 'Pending',
    })),
  ];

  return (
    <div className="lms-progress-dashboard">
      <LmsPageHeader
        title="My Progress"
        description="A read-only view of your course activity and academic records."
      />

      <section
        className="lms-progress-section"
        aria-labelledby="progress-course-title"
      >
        <header>
          <h2 id="progress-course-title">Course Progress</h2>
        </header>
        {courses.length ? (
          <div className="lms-progress-courses">
            {courses.map((course) => (
              <article className="lms-progress-course" key={course.id}>
                <span className="lms-eyebrow">
                  {course.program || 'Course'}
                </span>
                <h3>
                  <Link href={lmsHref(`/learn/courses/${course.id}`)}>
                    {course.title}
                  </Link>
                </h3>
                {course.progress.percentage === null ? (
                  <p>No required learning activities.</p>
                ) : (
                  <>
                    <div className="lms-progress-course__value">
                      <span>
                        {course.progress.completedItems} of{' '}
                        {course.progress.requiredItems} required learning
                        activities
                      </span>
                      <strong>{course.progress.percentage}%</strong>
                    </div>
                    <progress
                      aria-label={`${course.title} progress`}
                      max="100"
                      value={course.progress.percentage}
                    />
                  </>
                )}
                <div className="lms-progress-course__breakdown">
                  {course.sections.map((section) => (
                    <p key={section.id}>
                      {section.title}: {section.progress.completedItems}/
                      {section.progress.requiredItems} required learning
                      activities
                    </p>
                  ))}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="lms-progress-empty">Not available</p>
        )}
      </section>

      <section
        className="lms-progress-section"
        aria-labelledby="progress-attendance-title"
      >
        <header>
          <h2 id="progress-attendance-title">Attendance</h2>
          <Link href={lmsHref('/learn/attendance')}>Attendance details →</Link>
        </header>
        <div className="lms-progress-metrics">
          <ProgressCard
            title="Attendance"
            value={
              attendance.percentage === null
                ? 'Not available'
                : `${attendance.percentage}%`
            }
            detail={
              attendanceDenominator
                ? `${attendance.present + attendance.late} attended of ${attendanceDenominator} counted sessions`
                : 'No counted attendance sessions'
            }
          />
          <ProgressCard
            title="Present"
            value={String(attendance.present)}
            detail="Sessions marked present"
          />
          <ProgressCard
            title="Late"
            value={String(attendance.late)}
            detail="Sessions marked late"
          />
          <ProgressCard
            title="Absent"
            value={String(attendance.absent)}
            detail="Sessions marked absent"
          />
          <ProgressCard
            title="Excused"
            value={String(attendance.excused)}
            detail="Excluded by the established attendance denominator"
          />
        </div>
      </section>

      <section
        className="lms-progress-section"
        aria-labelledby="progress-sessions-title"
      >
        <header>
          <h2 id="progress-sessions-title">Sessions</h2>
          <Link href={lmsHref('/learn/schedule')}>View schedule →</Link>
        </header>
        <div className="lms-progress-metrics">
          <ProgressCard
            title="Eligible scheduled sessions"
            value={String(scheduled.length)}
            detail="Scheduled Batch sessions associated with your enrolled courses"
          />
          <ProgressCard
            title="Held classes"
            value={String(heldSessions)}
            detail="Class schedule status, separate from attendance and coursework"
          />
          <ProgressCard
            title="Upcoming classes"
            value={String(upcomingSessions)}
            detail="Scheduled classes not yet marked held"
          />
          <ProgressCard
            title="Curriculum sections completed"
            value={`${completedSections} of ${sectionCount}`}
            detail="All required learning activities in the section are complete"
          />
        </div>
      </section>

      <section
        className="lms-progress-section"
        aria-labelledby="progress-assignments-title"
      >
        <header>
          <h2 id="progress-assignments-title">Assignments</h2>
          <Link href={lmsHref('/learn/assignments')}>Open assignments →</Link>
        </header>
        <div className="lms-progress-metrics">
          <ProgressCard
            title="Submitted"
            value={String(submittedAssignments)}
            detail="Assignments with a submission"
          />
          <ProgressCard
            title="Pending"
            value={String(pendingAssignments.length)}
            detail="Assignments without a submission"
          />
          <ProgressCard
            title="Overdue"
            value={String(overdueAssignments.length)}
            detail="Unsubmitted assignments past their published due date"
          />
          <ProgressCard
            title="Graded"
            value="Not available"
            detail="Assignment reviews do not store numeric grades in the current model."
          />
        </div>
      </section>

      <section
        className="lms-progress-section"
        aria-labelledby="progress-assessments-title"
      >
        <header>
          <h2 id="progress-assessments-title">Assessments</h2>
          <Link href={lmsHref('/learn/assessments')}>Open assessments →</Link>
        </header>
        <div className="lms-progress-metrics">
          <ProgressCard
            title="Completed"
            value={String(completedAssessments.length)}
            detail="Eligible assessments with a submitted completion record"
          />
          <ProgressCard
            title="Remaining"
            value={String(availableAssessments.length)}
            detail="Published, configured assessments not yet completed"
          />
          <ProgressCard
            title="Latest available score"
            value={
              !recentResult
                ? 'No scores yet'
                : recentResult.percentage === null
                  ? recentResult.requiresReview
                    ? 'Awaiting review'
                    : 'No score available'
                  : `${recentResult.percentage}%`
            }
            detail={
              recentResult
                ? recentResult.item.title
                : 'No official score is available yet'
            }
          />
        </div>
      </section>

      <section
        className="lms-progress-section"
        aria-labelledby="progress-attention-title"
      >
        <header>
          <h2 id="progress-attention-title">Needs Your Attention</h2>
        </header>
        {needsAttention.length ? (
          <ul className="lms-progress-attention">
            {needsAttention.map((item) => (
              <li key={item.key}>
                <div>
                  <Link href={item.href}>{item.label}</Link>
                  <p>{item.context}</p>
                </div>
                <LmsStatusBadge status={item.status} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="lms-progress-empty">
            No outstanding assignments or assessments.
          </p>
        )}
      </section>
    </div>
  );
}
