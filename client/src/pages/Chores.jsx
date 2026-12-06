import { useState } from 'react';
import { ArrowLeftRight, RotateCcw, Pencil, UtensilsCrossed } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import * as choreApi from '../services/chores';
import SwapModal from '../components/SwapModal';
import ScheduleEditor from '../components/ScheduleEditor';
import ConfirmModal from '../components/ConfirmModal';
import Skeleton from '../components/Skeleton';
import { todayDayName } from '../utils/format';

function MemberPills({ members, accent, food }) {
  const list = members && members.length ? members : [];
  if (!list.length) {
    return <span className="sched-empty">—</span>;
  }
  return (
    <div className="sched-cell-wrap">
      <div className="sched-pills">
        {list.map((m) => (
          <span
            key={m._id || m.name}
            className="sched-pill"
            style={{ '--pill-accent': accent }}
          >
            <span className="sched-pill__dot" />
            {m.name || m}
          </span>
        ))}
      </div>
      {food && (
        <span className="sched-food" style={{ '--pill-accent': accent }}>
          <UtensilsCrossed size={10} /> {food}
        </span>
      )}
    </div>
  );
}

export default function Chores() {
  const { chores, today, users, loading, reloadChores } = useApp();
  const { isAdmin, runWithAuth } = useAuth();
  const toast = useToast();

  const [swapOpen, setSwapOpen] = useState(false);
  const [editingDay, setEditingDay] = useState(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [busy, setBusy] = useState(false);

  const doSwap = async ({ day, personA, personB }) => {
    setBusy(true);
    try {
      await runWithAuth({ title: 'Confirm Swap', subtitle: 'Admin PIN required', adminOnly: true }, async (token) => {
        await choreApi.swap(token, day, personA, personB);
      });
      toast.show('✓ Duties swapped successfully');
      setSwapOpen(false);
      await reloadChores();
    } catch (err) {
      if (err.message !== 'Cancelled') toast.show(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const doSaveDay = async ({ day, morningCooking, nightCooking, cleaning }) => {
    setBusy(true);
    try {
      await runWithAuth({ title: 'Save Schedule', subtitle: 'Admin PIN required', adminOnly: true }, async (token) => {
        await choreApi.updateDay(token, day, { morningCooking, nightCooking, cleaning });
      });
      toast.show('✓ Schedule updated');
      setEditingDay(null);
      await reloadChores();
    } catch (err) {
      if (err.message !== 'Cancelled') toast.show(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const doRestore = async () => {
    setConfirmRestore(false);
    setBusy(true);
    try {
      await runWithAuth({ title: 'Restore Default Schedule', subtitle: 'Admin PIN required', adminOnly: true }, async (token) => {
        await choreApi.restoreDefault(token);
      });
      toast.show('✓ Default schedule restored');
      await reloadChores();
    } catch (err) {
      if (err.message !== 'Cancelled') toast.show(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const todayName = todayDayName();

  return (
    <div className="page" style={{ gap: '12px' }}>
      {/* Compact Today + Admin Strip */}
      <section className="sched-today-strip">
        <div className="sched-today-strip__top">
          <div className="sched-today-strip__title">
            <span className="badge badge--today">TODAY</span>
            <strong>{todayName.toUpperCase()}</strong>
          </div>
          {isAdmin && (
            <div className="sched-today-strip__actions">
              <button type="button" className="btn btn--primary btn--xs" onClick={() => setSwapOpen(true)} disabled={busy}>
                <ArrowLeftRight size={13} /> Swap Duties
              </button>
              <button type="button" className="btn btn--ghost btn--xs" onClick={() => setConfirmRestore(true)} disabled={busy}>
                <RotateCcw size={13} /> Restore Default
              </button>
            </div>
          )}
        </div>

        {loading.chores || !today ? (
          <Skeleton height={36} />
        ) : (
          <div className="sched-today-strip__duties">
            <div className="sched-today-chip" style={{ '--chip-color': '#f59e0b' }}>
              <span className="sched-today-chip__lbl">🍳 Morning</span>
              <span className="sched-today-chip__val">
                {(today.morningCooking || []).map((u) => u.name).join(' & ') || '—'}
                {today.morningFood ? ` (${today.morningFood})` : ''}
              </span>
            </div>
            {today.nightCooking && today.nightCooking.length > 0 && (
              <div className="sched-today-chip" style={{ '--chip-color': '#f97316' }}>
                <span className="sched-today-chip__lbl">🌙 Night</span>
                <span className="sched-today-chip__val">
                  {today.nightCooking.map((u) => u.name).join(' & ')}
                  {today.nightFood ? ` (${today.nightFood})` : ''}
                </span>
              </div>
            )}
            <div className="sched-today-chip" style={{ '--chip-color': '#0ea5e9' }}>
              <span className="sched-today-chip__lbl">🧹 Cleaning</span>
              <span className="sched-today-chip__val">
                {(today.cleaning || []).map((u) => u.name).join(' & ') || '—'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Single-Screen Weekly Matrix */}
      {loading.chores ? (
        <div className="stack">
          <Skeleton height={280} />
        </div>
      ) : (
        <section className="sched-matrix card">
          <div className={`sched-matrix__head ${isAdmin ? 'has-admin' : ''}`}>
            <span>Day</span>
            <span>🍳 Morning Cooking</span>
            <span>🌙 Night Cooking</span>
            <span>🧹 Daily Cleaning</span>
            {isAdmin && <span style={{ textAlign: 'right' }}>Edit</span>}
          </div>

          <div className="sched-matrix__body">
            {chores.map((day) => {
              const isToday = day.day === todayName;
              return (
                <div key={day._id} className={`sched-row ${isToday ? 'sched-row--today' : ''} ${isAdmin ? 'has-admin' : ''}`}>
                  <div className="sched-row__day">
                    <span className="sched-row__day-full">{day.day}</span>
                    <span className="sched-row__day-short">{day.day.slice(0, 3)}</span>
                    {isToday && <span className="badge badge--today sched-today-dot">TODAY</span>}
                    {isAdmin && (
                      <button
                        type="button"
                        className="icon-btn icon-btn--xs sched-row__edit-mobile"
                        onClick={() => setEditingDay(day)}
                        aria-label={`Edit ${day.day}`}
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                  </div>

                  <div className="sched-row__col" data-label="🍳 Morning">
                    <MemberPills members={day.morningCooking} accent="#f59e0b" food={day.morningFood} />
                  </div>

                  <div className="sched-row__col" data-label="🌙 Night">
                    {day.nightCooking && day.nightCooking.length > 0 ? (
                      <MemberPills members={day.nightCooking} accent="#f97316" food={day.nightFood} />
                    ) : (
                      <span className="sched-weekend-off">Weekend Off</span>
                    )}
                  </div>

                  <div className="sched-row__col" data-label="🧹 Cleaning">
                    <MemberPills members={day.cleaning} accent="#0ea5e9" />
                  </div>

                  {isAdmin && (
                    <div className="sched-row__edit-desktop">
                      <button
                        type="button"
                        className="icon-btn icon-btn--xs"
                        onClick={() => setEditingDay(day)}
                        aria-label={`Edit ${day.day}`}
                        title={`Edit ${day.day}`}
                      >
                        <Pencil size={13} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <SwapModal open={swapOpen} onClose={() => setSwapOpen(false)} chores={chores} onConfirm={doSwap} loading={busy} />

      <ScheduleEditor
        open={Boolean(editingDay)}
        onClose={() => setEditingDay(null)}
        chores={chores}
        users={users}
        initialDay={editingDay?.day}
        onSave={doSaveDay}
        loading={busy}
      />

      <ConfirmModal
        open={confirmRestore}
        onClose={() => setConfirmRestore(false)}
        onConfirm={doRestore}
        title="Restore Default Schedule"
        message="Restore the original Sweet Home weekly schedule? Your current custom schedule will be replaced."
        confirmLabel="Restore"
      />
    </div>
  );
}
