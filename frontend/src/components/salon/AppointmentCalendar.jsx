import { useEffect, useMemo, useRef, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import bootstrapPlugin from "@fullcalendar/bootstrap5";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import listPlugin from "@fullcalendar/list";
import timeGridPlugin from "@fullcalendar/timegrid";
import { Button, Icon } from "@/components/Component";
import { appointmentStatusClass } from "@/components/salon/AppointmentStatusBadge";
import StaffDayBoard from "@/components/salon/StaffDayBoard";

const VIEWS = [
  { type: "dayGridMonth", label: "Month" },
  { type: "timeGridWeek", label: "Week" },
  { type: "timeGridDay", label: "Day" },
  { type: "listWeek", label: "List" },
  { type: "staff", label: "Staff" },
];

const TIME_FORMAT = {
  hour: "numeric",
  minute: "2-digit",
  meridiem: "lowercase",
};

const toISODate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

// FullCalendar keeps the "+N more" popover inside the window, but the calendar
// card clips whatever leaves its own edges, so pull it back inside the card.
const keepPopoverInCard = (card) => {
  const popover = card?.querySelector(".fc-more-popover");
  if (!popover) return;
  const gap = 8;
  const box = card.getBoundingClientRect();
  const pop = popover.getBoundingClientRect();
  const left = Math.max(Math.min(pop.left, box.right - gap - pop.width), box.left + gap);
  const bottom = Math.min(box.bottom, window.innerHeight) - gap;
  const top = Math.max(Math.min(pop.top, bottom - pop.height), box.top + gap);
  popover.style.left = `${popover.offsetLeft + left - pop.left}px`;
  popover.style.top = `${popover.offsetTop + top - pop.top}px`;
};

const AppointmentCalendar = ({
  appointments,
  onAppointmentClick,
  onDateSelect,
  selectedDate,
  onDateChange,
  focusDate,
  staff = [],
  onSlotClick,
}) => {
  const calendarRef = useRef(null);
  const cardRef = useRef(null);
  // FullCalendar's own toolbar cannot share a row with the card title, so the
  // bar below is ours and these mirror whatever the calendar currently shows.
  const [title, setTitle] = useState("");
  const [view, setView] = useState("dayGridMonth");
  const [expandedWeekDate, setExpandedWeekDate] = useState("");
  const api = () => calendarRef.current?.getApi();

  // The staff board replaces FullCalendar for one day, so it borrows the same
  // header: prev/next/Today step that day instead of the calendar's range.
  const isStaffView = view === "staff";
  const boardDate = useMemo(
    () => (selectedDate ? new Date(`${selectedDate}T00:00`) : new Date()),
    [selectedDate]
  );

  const shiftDay = (days) => {
    const next = new Date(boardDate);
    next.setDate(next.getDate() + days);
    onDateChange?.(toISODate(next));
  };

  const changeView = (type) => {
    if (type === "staff") {
      if (!selectedDate) onDateChange?.(toISODate(new Date()));
      setView("staff");
      return;
    }
    // Leaving the board remounts FullCalendar, which reads initialView/Date.
    if (isStaffView) setView(type);
    else api()?.changeView(type);
  };

  const expandWeekDay = (date) => {
    const day = toISODate(date);
    setExpandedWeekDate(day);
    onDateChange?.(day);
  };

  const weekExpansionCss = useMemo(() => {
    if (view !== "timeGridWeek" || !expandedWeekDate) return "";

    return `
      .appointment-calendar[data-expanded-week-day="${expandedWeekDate}"] .fc-timeGridWeek-view .fc-col-header-cell,
      .appointment-calendar[data-expanded-week-day="${expandedWeekDate}"] .fc-timeGridWeek-view .fc-timegrid-col {
        width: 8% !important;
        min-width: 3.75rem;
      }

      .appointment-calendar[data-expanded-week-day="${expandedWeekDate}"] .fc-timeGridWeek-view .fc-col-header-cell[data-date="${expandedWeekDate}"],
      .appointment-calendar[data-expanded-week-day="${expandedWeekDate}"] .fc-timeGridWeek-view .fc-timegrid-col[data-date="${expandedWeekDate}"] {
        width: 42% !important;
        min-width: 18rem;
      }
    `;
  }, [expandedWeekDate, view]);

  // The popover mounts empty and grows as its cards render, so re-fit it on
  // every content change rather than once after the click.
  useEffect(() => {
    const card = cardRef.current;
    const observer = new MutationObserver(() => keepPopoverInCard(card));
    observer.observe(card, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  // A date filter is useless if the calendar keeps showing the current month.
  useEffect(() => {
    if (focusDate) calendarRef.current?.getApi()?.gotoDate(focusDate);
  }, [focusDate]);

  // Empty upcoming week days get an "Add Appointment" card instead of a blank column.
  const bookedDays = useMemo(
    () => new Set(appointments.map((item) => toISODate(new Date(item.startTime)))),
    [appointments]
  );

  const events = useMemo(
    () =>
      appointments.map((appointment) => ({
        id: appointment.id,
        title: appointment.customer?.name || "Customer",
        start: appointment.startTime,
        end: appointment.endTime,
        classNames: [appointmentStatusClass(appointment.status)],
        extendedProps: {
          appointmentCode: appointment.appointmentCode,
          status: appointment.status,
          staff: appointment.staff?.name || "Unassigned",
          branch: appointment.branch?.name,
          amount: appointment.estimatedAmount,
          services: appointment.services?.map((item) => item.serviceName).join(", "),
        },
      })),
    [appointments]
  );

  return (
    <div className="card card-bordered">
      <div className="card-inner border-bottom appt-calendar-head">
        <span className="appt-calendar-head-icon">
          <Icon name="calender-date" />
        </span>
        <h5 className="title mb-0">Appointment Calendar</h5>
        <Button
          color="light"
          className="btn-icon"
          aria-label="Previous"
          onClick={() => (isStaffView ? shiftDay(-1) : api()?.prev())}
        >
          <Icon name="chevron-left" />
        </Button>
        <Button
          color="light"
          className="btn-icon"
          aria-label="Next"
          onClick={() => (isStaffView ? shiftDay(1) : api()?.next())}
        >
          <Icon name="chevron-right" />
        </Button>
        <span className="appt-calendar-range">
          {isStaffView
            ? boardDate.toLocaleDateString(undefined, {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })
            : title}
        </span>
        <div className="appt-calendar-views">
          {/* "Today" is the day view pinned to the current date, so the today
              and day screens are the same UI. */}
          <Button
            color="light"
            onClick={() =>
              isStaffView
                ? onDateChange?.(toISODate(new Date()))
                : api()?.changeView("timeGridDay", new Date())
            }
          >
            Today
          </Button>
          <div className="btn-group">
            {VIEWS.map((item) => (
              <Button
                key={item.type}
                color={view === item.type ? "primary" : "light"}
                onClick={() => changeView(item.type)}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>
      </div>
      <div
        ref={cardRef}
        className="card-inner appointment-calendar"
        data-expanded-week-day={expandedWeekDate || undefined}
      >
        {weekExpansionCss ? <style>{weekExpansionCss}</style> : null}
        {isStaffView ? (
          <StaffDayBoard
            date={boardDate}
            staff={staff}
            appointments={appointments}
            onAppointmentClick={onAppointmentClick}
            onSlotClick={onSlotClick}
          />
        ) : (
          <FullCalendar
            ref={calendarRef}
            plugins={[
              dayGridPlugin,
              timeGridPlugin,
              listPlugin,
              bootstrapPlugin,
              interactionPlugin,
            ]}
            events={events}
            initialView={view}
            initialDate={boardDate}
            headerToolbar={false}
            datesSet={(arg) => {
              setTitle(arg.view.title);
              setView(arg.view.type);
              if (arg.view.type !== "timeGridWeek") setExpandedWeekDate("");
            }}
            views={{
              dayGridMonth: {
                titleFormat: { month: "long", year: "numeric" },
                dayHeaderFormat: { weekday: "short" },
              },
              timeGridWeek: {
                titleFormat: { month: "short", day: "numeric", year: "numeric" },
                displayEventEnd: true,
              },
              timeGridDay: {
                titleFormat: {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                },
                displayEventEnd: true,
              },
            }}
            // Week header stacks the weekday over the date, as in the design.
            dayHeaderContent={(arg) =>
              arg.view.type === "timeGridWeek" ? (
                <button
                  type="button"
                  className="appt-dayhead appt-dayhead-button"
                  onClick={() => expandWeekDay(arg.date)}
                  aria-label={`Expand ${arg.date.toLocaleDateString(undefined, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}`}
                >
                  <span className="appt-dayhead-name">
                    {arg.date.toLocaleDateString(undefined, { weekday: "short" })}
                    {arg.isToday && <span className="appt-dayhead-today">Today</span>}
                  </span>
                  <span className="appt-dayhead-date">
                    {arg.date.toLocaleDateString(undefined, {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </button>
              ) : true
            }
            themeSystem="bootstrap5"
            height="auto"
            nowIndicator
            allDaySlot={false}
            dayMaxEvents={3}
            expandRows
            slotMinTime="07:00:00"
            slotMaxTime="23:00:00"
            slotDuration="00:30:00"
            slotLabelInterval="01:00:00"
            slotLabelFormat={TIME_FORMAT}
            eventTimeFormat={TIME_FORMAT}
            dayCellContent={(arg) =>
              arg.view.type === "timeGridWeek" ? (
                !arg.isPast && !bookedDays.has(toISODate(arg.date)) ? (
                  <button
                    type="button"
                    className="appt-add-slot"
                    onClick={() => onDateSelect?.({ date: arg.date, allDay: true })}
                  >
                    <Icon name="plus" />
                    <span>Add Appointment</span>
                  </button>
                ) : null
              ) : true
            }
            dateClick={(info) => {
              if (info.jsEvent.target.closest(".appt-add-slot")) return;
              if (info.view.type === "timeGridWeek") {
                expandWeekDay(info.date);
                return;
              }
              onDateSelect?.(info);
            }}
            dayCellClassNames={(info) => {
              if (info.isPast) return ["appointment-calendar-past-day"];
              return toISODate(info.date) === selectedDate
                ? ["appointment-calendar-selected-day"]
                : ["appointment-calendar-bookable-day"];
            }}
            eventContent={(arg) =>
              arg.view.type === "timeGridWeek" ? (
                <div className="appt-ev appt-ev-card">
                  <span className="appt-ev-time">
                    <Icon name="clock" />
                    {arg.timeText}
                  </span>
                  <span className="appt-ev-title">{arg.event.title}</span>
                  <span className="appt-ev-service">
                    {arg.event.extendedProps.services}
                  </span>
                  <span className="appt-ev-staff">
                    <Icon name="user-alt" />
                    {arg.event.extendedProps.staff}
                  </span>
                  <span className="appt-ev-avatar" aria-hidden="true">
                    {initials(arg.event.extendedProps.staff)}
                  </span>
                </div>
              ) : (
              <div className="appt-ev">
                <span className="appt-ev-time">
                  <span className="appt-ev-dot" />
                  {arg.timeText}
                </span>
                <span className="appt-ev-title">{arg.event.title}</span>
                <span className="appt-ev-meta">
                  <span className="appt-ev-service">
                    {arg.event.extendedProps.services}
                  </span>
                  <span className="appt-ev-staff">
                    <Icon name="user-alt" />
                    {arg.event.extendedProps.staff}
                  </span>
                </span>
              </div>
          )
          }
          eventClick={(info) => {
            const appointment = appointments.find(
              (item) => item.id === info.event.id
            );
            if (appointment) onAppointmentClick(appointment);
          }}
          eventDidMount={(info) => {
            const props = info.event.extendedProps;
            info.el.removeAttribute("title");
            info.el.setAttribute(
              "aria-label",
              [
                props.appointmentCode,
                props.services,
                props.staff,
                props.branch,
                props.status,
              ]
                .filter(Boolean)
                .join(" - ")
            );
          }}
        />
        )}
      </div>
    </div>
  );
};

export default AppointmentCalendar;


