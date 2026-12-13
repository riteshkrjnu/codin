import { coursePath, useSiteData } from '../site/data';
import EventFormModal from '../components/EventFormModal';
import { executiveManage } from '../site/ExecutivePrograms';
import { Catalogue } from '../site/PublicPages';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { getEffectiveStatus } from "../lib/courseStatus";
import { useAuth } from "../context/AuthContext";

export default function ResidentialCourses() {
  const { user } = useAuth();
  const { data, refresh } = useSiteData();
  const courses = useMemo(() => data.courses.filter(course => /residential/i.test(course.type || '')), [data.courses]);
  const [addSingle, setAddSingle] = useState(false);
  const programs = (data.executivePrograms || []).filter(item => item.kind === 'residential').map(item => {
    const runs = item.cohorts || [];
    const upcoming = runs.filter((run: any) => getEffectiveStatus(run) === 'Upcoming').sort((a: any, b: any) => (a.startDate || '9999').localeCompare(b.startDate || '9999'))[0];
    const current = runs.find((run: any) => getEffectiveStatus(run) === 'Ongoing') || upcoming || runs[0];
    return { ...item, type: 'W2M Residential Program', programKind: 'residential', startDate: current?.startDate,
      endDate: current?.endDate, status: item.status === 'Archived' ? 'Archived' : getEffectiveStatus(current || item) };
  });
  const [courseStatuses, setCourseStatuses] = useState<{ [slug: string]: any }>(
    {},
  );

  useEffect(() => {
    if (!user?.token || courses.length === 0) return;
    async function fetchAllStatuses() {
      const statuses: { [slug: string]: any } = {};
      await Promise.all(
        courses.map(async (c) => {
          try {
            const headers = { Authorization: `Bearer ${user.token}` };
            const statusRes = await fetch(
              `/api/events/${c.slug}/my-status?isCourse=true`,
              { headers },
            );
            if (statusRes.ok) {
              const data = await statusRes.json();
              statuses[c.slug] = data;
            }
          } catch (e) {
            console.error("Error loaded status for " + c.slug, e);
          }
        }),
      );
      setCourseStatuses(statuses);
    }
    fetchAllStatuses();
  }, [user, courses]);

  return <><Catalogue kind="residential" controls={{records:[...programs, ...courses],
    toolbar: user && ['admin','superadmin'].includes(user.role) ? <div className="section-actions"><button className="action" onClick={() => setAddSingle(true)}>Add single Residential course</button><Link className="action action-secondary" to={executiveManage + '&new=1&starter=residential'}>Add organiser-led program</Link><Link to="/admin?tab=courses">Manage courses →</Link></div> : undefined,
    actions: course => <Link to={coursePath(course)}>{courseStatuses[course.slug]?.registration?'View registration & learning':'Programme details & registration'} →</Link>,
  }}/>
    {addSingle && <EventFormModal isOpen isCourse heading="Add Residential course" token={user?.token}
      onClose={() => setAddSingle(false)} onSuccess={() => refresh()} />}
  </>;
}
