import { CLIMBS } from '@/utils/climbing';
import { ClimbingIcon } from '@/components/ClimbingIcon';
import {
  formatPace,
  titleForRun,
  formatRunTime,
  Activity,
  RunIds,
  getClimbCategory,
  isManualClimbRecord,
  isArcheryActivity,
  isFitnessActivity,
  M_TO_DIST,
  M_TO_ELEV,
} from '@/utils/utils';
import { SHOW_ELEVATION_GAIN } from '@/utils/const';
import { ARCHERY_COLOR, ArcheryIcon } from '../ArcheryIcon';
import styles from './style.module.css';

interface IRunRowProperties {
  elementIndex: number;
  locateActivity: (_runIds: RunIds) => void;
  run: Activity;
  runIndex: number;
  setRunIndex: (_ndex: number) => void;
}

const RunRow = ({
  elementIndex,
  locateActivity,
  run,
  runIndex,
  setRunIndex,
}: IRunRowProperties) => {
  const climbCat = getClimbCategory(run);
  const climb = climbCat ? CLIMBS[climbCat] : null;
  const isArchery = !climb && isArcheryActivity(run);
  const isFitness = isFitnessActivity(run);
  const isManual = climbCat ? isManualClimbRecord(run) : false;

  const distance = isManual
    ? '-'
    : isFitness || isArchery
    ? run.distance > 0
      ? (run.distance / M_TO_DIST).toFixed(2)
      : '-'
    : (run.distance / M_TO_DIST).toFixed(2);
  const paceParts = (climbCat || isFitness || isArchery) ? null : (run.average_speed ? formatPace(run.average_speed) : null);
  const heartRate = run.average_heartrate;
  const runTime = isManual ? '手动打卡' : formatRunTime(run.moving_time);
  const handleClick = () => {
    if (runIndex === elementIndex) {
      setRunIndex(-1);
      locateActivity([]);
      return;
    }
    setRunIndex(elementIndex);
    locateActivity([run.run_id]);
  };

  return (
    <tr
      className={`${styles.runRow} ${runIndex === elementIndex ? styles.selected : ''}`}
      key={run.start_date_local}
      onClick={handleClick}
    >
      <td>
        {titleForRun(run)}
        {isArchery && (
          <span
            className="inline-flex items-center gap-1 align-middle whitespace-nowrap rounded-full"
            style={{
              marginLeft: '6px',
              padding: '1px 6px',
              fontSize: '10px',
              backgroundColor: `${ARCHERY_COLOR}26`,
              color: ARCHERY_COLOR,
              border: `1px solid ${ARCHERY_COLOR}59`,
            }}
          >
            <ArcheryIcon width={12} height={12} />
            射箭
          </span>
        )}
        {isFitness && (
          <span
            style={{
              marginLeft: '6px',
              padding: '1px 6px',
              fontSize: '10px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(204, 255, 0, 0.15)',
              color: '#ccff00',
              border: '1px solid rgba(204, 255, 0, 0.35)',
              whiteSpace: 'nowrap',
            }}
          >
            🏋️ 室内健身
          </span>
        )}
        {climb && (
          <span
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full align-middle"
            style={{
              marginLeft: '6px',
              padding: '1px 6px',
              fontSize: '10px',
              backgroundColor: climb.color + '26',
              color: climb.color,
              border: '1px solid ' + climb.color + '59',
            }}
          >
            <ClimbingIcon size={13} />
            {climb.label}{isManual ? '·打卡' : ''}
          </span>
        )}
      </td>
      <td>{distance}</td>
      {SHOW_ELEVATION_GAIN && (
        <td>{((run.elevation_gain ?? 0) * M_TO_ELEV).toFixed(1)}</td>
      )}
      <td>{paceParts || '-'}</td>
      <td>{heartRate && heartRate.toFixed(0)}</td>
      <td>{runTime}</td>
      <td className={styles.runDate}>{run.start_date_local}</td>
    </tr>
  );
};

export default RunRow;
