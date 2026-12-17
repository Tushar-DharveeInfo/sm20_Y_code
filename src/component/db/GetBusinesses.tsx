import {useEffect} from 'react'
import { useActivities, useBusinessTickets } from '@n20a/libfsdb'


function LogActivitiesComponent({ activityData }: { activityData: any }) {
    const { loading: activitiesLoading, error: activitiesError, createActivity } = useActivities('b-100');
    useEffect(() => {
      createActivity(activityData);
    }, []);

    return (
        <div>
          {activitiesLoading && <p>Logging...</p>}
          {activitiesError && <p>Error: {activitiesError}</p>}
        </div>
    )
}

function GetLoggedActivities() {
  const { loading: activitiesLoading, error: activitiesError, activities, getActivities } = useActivities('b-100');

  useEffect(() => {
    getActivities();
  }, []);

  return (
    <div>
      {!activitiesLoading && !activitiesError &&  
        (activities ?? []).map((activity: any) => (
          <p key={activity.id}>{activity.description}</p>
        ))
      }
      {activitiesLoading && <p>Logging...</p>}
      {activitiesError && <p>Error: {activitiesError}</p>}
    </div>
  );
}

export {GetLoggedActivities as getLoggedActivities, LogActivitiesComponent}
