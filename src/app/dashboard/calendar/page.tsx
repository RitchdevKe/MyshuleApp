import React from 'react';
import CalendarClient from './CalendarClient';
import { getCalendarEvents } from './actions';

export default async function CalendarPage() {
  const { events, terms } = await getCalendarEvents();

  return <CalendarClient initialEvents={events} terms={terms} />;
}
