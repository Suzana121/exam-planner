import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Profile } from '../api/auth';
import { joinClassroom, listClassrooms, type LearnerClassroom } from '../api/classrooms';
import { useSession } from '../auth/AuthContext';
import {
  ClassroomsStatus,
  EnrolledCards,
  NoClassroomsYet,
  TeachingCards,
} from '../classrooms/ClassroomCards';
import {
  classroomTitle,
  codeFromLink,
  JOIN_CODE_FIELD_MAX,
  withJoined,
} from '../classrooms/classrooms';
import { Field } from '../components/Field';
import { FormError } from '../components/FormError';
import { LearnerTabs } from '../components/LearnerTabs';
import { textOf, useFormAction } from '../hooks/useFormAction';
import { useLearnerParam } from '../hooks/useLearnerParam';
import { useOwnExams } from '../shell/AppShell';
import { useLoad } from '../hooks/useLoad';
import { classroomsPath } from '../lib/paths';
import { showsTeaching } from '../shell/nav';

const KEEP = ['code'];

/**
 * /classrooms[?learner=<id>][&code=]: join a classroom, the classrooms the learner is in, and
 * for a teacher the classrooms they run. A guardian picks whose classrooms are open, and the
 * join form acts for that learner; `code` comes from a teacher's `/join?code=` link.
 */
export function Classrooms() {
  const session = useSession();
  const { user } = session;
  const { learner, isSelf } = useLearnerParam();
  const [params, setParams] = useSearchParams();
  const code = codeFromLink(params.get('code'));

  const [load, setData] = useLoad(
    (signal) => listClassrooms(isSelf ? undefined : learner.id, signal),
    learner.id,
  );
  // What the last join did, shown while the same learner's classrooms are open.
  const [joined, setJoined] = useState<Joined | null>(null);

  function onJoined(classroom: LearnerClassroom, alreadyJoined: boolean) {
    // Made under this learner's key: dropped if the guardian has picked someone else since.
    setData((data) => ({ ...data, enrolled: withJoined(data.enrolled, classroom) }));
    setJoined({ learnerId: learner.id, classroom, alreadyJoined });
    // The code from the link has done its job; a reload should not offer it again.
    if (params.has('code')) {
      setParams(
        (previous) => {
          previous.delete('code');
          return previous;
        },
        { replace: true },
      );
    }
  }

  const teaching = isSelf && load.status === 'ready' ? load.data.teaching : [];
  const teacherView = isSelf && showsTeaching(session, teaching.length);
  const name = <bdi>{learner.displayName}</bdi>;

  return (
    <div className="page">
      <header className="page-head">
        <h1>{isSelf ? 'הכיתות שלי' : <>הכיתות של {name}</>}</h1>
        <p className="lede">
          {teacherView
            ? 'פותחים כיתה, משתפים את הקוד, והתלמידים מצטרפים.'
            : 'מצטרפים לכיתה עם הקוד מהמורה.'}
        </p>
      </header>

      <LearnerTabs
        label="של מי הכיתות"
        // The link's code stays while the guardian picks who joins.
        pathFor={(learnerId) => classroomsPath({ learnerId, activeUserId: user.id, code })}
      />

      {joined && joined.learnerId === learner.id ? (
        <p className="notice" role="status">
          <JoinedText joined={joined} learner={isSelf ? null : learner} />
        </p>
      ) : null}

      {/* A learner comes here to join; a teacher, to their classrooms (unless a link brought
          a code), so on phones the join form comes last for them. On wide screens it sits in
          its own column either way. */}
      <div className="class-list-layout" data-join={teacherView && !code ? 'last' : undefined}>
        <JoinPanel
          // A new learner starts with a clean form (and the link's code, if any).
          key={learner.id}
          learner={learner}
          isSelf={isSelf}
          code={code}
          onJoined={onJoined}
        />

        {load.status !== 'ready' ? (
          <ClassroomsStatus load={load} />
        ) : (
          <>
            {teacherView ? (
              <section className="home-section" aria-labelledby="teaching-title">
                <h2 id="teaching-title">הכיתות שאני מלמד/ת</h2>
                {teaching.length > 0 ? (
                  <TeachingCards classrooms={teaching} />
                ) : (
                  <NoClassroomsYet />
                )}
              </section>
            ) : null}

            {teacherView && load.data.enrolled.length === 0 ? null : (
              <section className="home-section" aria-labelledby="enrolled-title">
                <h2 id="enrolled-title">
                  {isSelf ? 'הכיתות שאני לומד/ת בהן' : <>הכיתות ש{name} לומד/ת בהן</>}
                </h2>
                {load.data.enrolled.length > 0 ? (
                  <EnrolledCards classrooms={load.data.enrolled} />
                ) : (
                  <p className="empty">
                    {isSelf ? 'עוד לא הצטרפת לאף כיתה.' : <>{name} עוד לא בכיתה.</>} כותבים את הקוד
                    מהמורה בטופס ״הצטרפות לכיתה״ ולוחצים על ״הצטרפות״.
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

interface Joined {
  learnerId: string;
  classroom: LearnerClassroom;
  alreadyJoined: boolean;
}

/** What a join did. `learner` is the child a guardian joined for, or null for oneself. */
function JoinedText({ joined, learner }: { joined: Joined; learner: Profile | null }) {
  const title = <bdi>{classroomTitle(joined.classroom)}</bdi>;
  if (!learner) {
    return joined.alreadyJoined ? <>כבר הצטרפת לכיתה {title}.</> : <>הצטרפת לכיתה {title}.</>;
  }
  const name = <bdi>{learner.displayName}</bdi>;
  return joined.alreadyJoined ? (
    <>
      {name} כבר בכיתה {title}.
    </>
  ) : (
    <>
      הכיתה {title} נוספה לכיתות של {name}.
    </>
  );
}

/** One code field and the button. Joins for the learner whose classrooms are open. */
function JoinPanel({
  learner,
  isSelf,
  code,
  onJoined,
}: {
  learner: Profile;
  isSelf: boolean;
  code: string;
  onJoined: (classroom: LearnerClassroom, alreadyJoined: boolean) => void;
}) {
  const { refresh } = useOwnExams();
  const [state, submit, pending] = useFormAction(async (form) => {
    const result = await joinClassroom(textOf(form, 'code'), isSelf ? undefined : learner.id);
    // Joining gives the learner an exam for each of the classroom's open materials.
    if (isSelf) refresh();
    onJoined(result.classroom, result.alreadyJoined);
  }, KEEP);

  return (
    <section className="panel join-panel" aria-labelledby="join-title">
      <h2 id="join-title">
        {isSelf ? (
          'הצטרפות לכיתה'
        ) : (
          <>
            הצטרפות לכיתה בשביל <bdi>{learner.displayName}</bdi>
          </>
        )}
      </h2>
      <form action={submit} className="form join-form">
        <Field
          label="קוד הכיתה"
          name="code"
          dir="ltr"
          required
          autoComplete="off"
          autoCapitalize="characters"
          inputMode="text"
          spellCheck={false}
          maxLength={JOIN_CODE_FIELD_MAX}
          placeholder="K7M2QX…"
          translate="no"
          className="code-input"
          hint={
            code
              ? 'הקוד מהקישור כבר כתוב. בודקים שזה הקוד מהמורה ולוחצים על ״הצטרפות״.'
              : '6 אותיות ומספרים באנגלית, כמו שהמורה נתן/ה.'
          }
          defaultValue={state.values.code ?? code}
        />
        <FormError message={state.error} />
        <button type="submit" className="button" disabled={pending}>
          {pending ? 'מצטרפים…' : 'הצטרפות'}
        </button>
      </form>
    </section>
  );
}
