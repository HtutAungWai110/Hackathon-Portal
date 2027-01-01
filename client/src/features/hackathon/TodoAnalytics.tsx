import type { TodoCategory, TodoTask } from './todo-api';

type TodoAnalyticsProps = {
  categories: TodoCategory[];
};

const STATUS_LABEL: Record<TodoTask['status'], string> = {
  TODO: 'Not started',
  IN_PROGRESS: 'Under way',
  DONE: 'Done',
};

const STATUS_TONE: Record<TodoTask['status'], string> = {
  TODO: 'todo',
  IN_PROGRESS: 'progress',
  DONE: 'done',
};

/**
 * A compact scoreboard above the todo board: how much of the work is done,
 * what is in flight, and where each category stands. Everything is derived
 * from the already loaded categories, so it updates with every task change.
 */
export function TodoAnalytics({ categories }: TodoAnalyticsProps) {
  const taskEntries = categories.flatMap((category) =>
    category.tasks.map((task) => ({ task, categoryName: category.name })),
  );
  const total = taskEntries.length;
  const done = taskEntries.filter(({ task }) => task.status === 'DONE').length;
  const inProgress = taskEntries.filter(
    ({ task }) => task.status === 'IN_PROGRESS',
  ).length;
  const notStarted = total - done - inProgress;
  const unassigned = taskEntries.filter(
    ({ task }) => task.assignments.length === 0,
  ).length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  const sharePct = (count: number) =>
    total === 0 ? 0 : (count / total) * 100;

  const categoryRows = categories
    .filter((category) => category.tasks.length > 0)
    .map((category) => {
      const categoryTotal = category.tasks.length;
      const categoryDone = category.tasks.filter(
        (task) => task.status === 'DONE',
      ).length;
      const categoryProgress = category.tasks.filter(
        (task) => task.status === 'IN_PROGRESS',
      ).length;
      return {
        id: category.id,
        name: category.name,
        done: categoryDone,
        progress: categoryProgress,
        total: categoryTotal,
      };
    });

  const barLabel =
    total === 0
      ? 'No tasks yet'
      : `${percent}% complete: ${done} done, ${inProgress} under way, ${notStarted} not started`;

  return (
    <section className="todo-analytics" aria-label="Team work progress">
      <div className="todo-analytics__head">
        <p className="hackathon-eyebrow">Progress</p>
        <ul className="todo-analytics__legend">
          <li className="todo-analytics__chip">
            <span
              className="todo-analytics__dot todo-analytics__dot--done"
              aria-hidden="true"
            />
            Done <strong>{done}</strong>
          </li>
          <li className="todo-analytics__chip">
            <span
              className="todo-analytics__dot todo-analytics__dot--progress"
              aria-hidden="true"
            />
            Under way <strong>{inProgress}</strong>
          </li>
          <li className="todo-analytics__chip">
            <span
              className="todo-analytics__dot todo-analytics__dot--todo"
              aria-hidden="true"
            />
            Not started <strong>{notStarted}</strong>
          </li>
        </ul>
      </div>

      <div className="todo-analytics__main">
        <div className="todo-analytics__score">
          <p
            className={
              total > 0 && percent === 100
                ? 'todo-analytics__percent todo-analytics__percent--complete'
                : 'todo-analytics__percent'
            }
          >
            {percent}
            <span className="todo-analytics__percent-mark">%</span>
          </p>
          <p className="todo-analytics__caption">
            {total === 0
              ? 'No tasks yet'
              : `${done} of ${total} ${total === 1 ? 'task' : 'tasks'} done`}
          </p>
        </div>

        <div className="todo-analytics__chart">
          <div
            className={
              total === 0
                ? 'todo-analytics__bar todo-analytics__bar--empty'
                : 'todo-analytics__bar'
            }
            role="img"
            aria-label={barLabel}
          >
            {total > 0 ? (
              <>
                <span
                  className="todo-analytics__bar-seg todo-analytics__bar-seg--done"
                  style={{ width: `${sharePct(done)}%` }}
                />
                <span
                  className="todo-analytics__bar-seg todo-analytics__bar-seg--progress"
                  style={{ width: `${sharePct(inProgress)}%` }}
                />
                <span
                  className="todo-analytics__bar-seg todo-analytics__bar-seg--todo"
                  style={{ width: `${sharePct(notStarted)}%` }}
                />
              </>
            ) : null}
          </div>

          <div className="todo-analytics__meta">
            {total === 0 ? (
              <span>Add a task and progress shows up here.</span>
            ) : (
              <>
                <span>
                  {inProgress} under way
                </span>
                <span>{notStarted} not started</span>
                <span
                  className={
                    unassigned > 0
                      ? 'todo-analytics__meta-item todo-analytics__meta-item--warn'
                      : 'todo-analytics__meta-item'
                  }
                >
                  {unassigned} unassigned
                </span>
              </>
            )}
          </div>

          {total > 0 ? (
            <div className="todo-analytics__map-wrap">
              <span className="todo-analytics__map-label">Task map</span>
              <div
                className="todo-analytics__map"
                role="img"
                aria-label={`${total} ${total === 1 ? 'task' : 'tasks'} by status`}
              >
                {taskEntries.map(({ task, categoryName }) => (
                  <span
                    key={task.id}
                    className={`todo-analytics__tile todo-analytics__tile--${STATUS_TONE[task.status]}`}
                    title={`${task.title} · ${STATUS_LABEL[task.status]} · ${categoryName}`}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {categoryRows.length > 0 ? (
        <ul
          className="todo-analytics__categories"
          aria-label="Progress by category"
        >
          {categoryRows.map((category) => (
            <li className="todo-analytics__category" key={category.id}>
              <div className="todo-analytics__category-head">
                <span
                  className="todo-analytics__category-name"
                  title={category.name}
                >
                  {category.name}
                </span>
                <span className="todo-analytics__category-count">
                  {category.done}/{category.total}
                </span>
              </div>
              <span
                className="todo-analytics__category-bar"
                aria-hidden="true"
              >
                <span
                  className="todo-analytics__category-seg todo-analytics__category-seg--done"
                  style={{
                    width: `${(category.done / category.total) * 100}%`,
                  }}
                />
                <span
                  className="todo-analytics__category-seg todo-analytics__category-seg--progress"
                  style={{
                    width: `${(category.progress / category.total) * 100}%`,
                  }}
                />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
