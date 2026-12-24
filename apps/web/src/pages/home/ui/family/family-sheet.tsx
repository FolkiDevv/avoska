import { MAX_PERSON, setPerson } from "@avoska/domain";
import { useEffect, useId } from "react";
import type { FamilyDevice } from "@/entities/family";
import { LineIcon } from "@/shared/ui/line-icon";
import { ago } from "../../lib/words";
import { useHome, useIsHead, useList, useToday } from "../../model/home-context";
import { Avatar, avatarOf } from "../avatar/avatar";
import { Sheet } from "../sheet/sheet";
import "./family-sheet.css";

export function FamilySheet() {
  const list = useList();
  const { client, screens, session } = useHome();
  const isHead = useIsHead();
  // Who is online changes all the time, so it is asked only when somebody looks.
  useEffect(() => void client.refresh(), [client]);
  const members = membersOf(session.devices, session.family.head);
  return (
    <Sheet label="Семья">
      <OwnName />
      <h3>В семье</h3>
      <ul className="members">
        {members.map(({ member, devices }) => (
          <Member key={member} member={member} devices={devices} />
        ))}
      </ul>
      {isHead ? (
        <>
          <button
            type="button"
            className="primary wide"
            onClick={() => screens.open({ type: "invite" })}
          >
            Пригласить
          </button>
          <button
            type="button"
            className="way"
            onClick={() => screens.open({ type: "invite", own: true })}
          >
            <span>Подключить своё устройство</span>
            <small />
            <LineIcon name="next" />
          </button>
          {members.length > 1 && (
            <button type="button" className="way" onClick={() => screens.open({ type: "head" })}>
              <span>Передать роль главы</span>
              <small />
              <LineIcon name="next" />
            </button>
          )}
        </>
      ) : (
        <p className="dim">Приглашает и исключает только глава семьи.</p>
      )}
      <button type="button" className="way" onClick={() => screens.open({ type: "departments" })}>
        <span>Отделы магазина</span>
        <small>{list.departments().length}</small>
        <LineIcon name="next" />
      </button>
      <button type="button" className="link danger" onClick={() => screens.open({ type: "leave" })}>
        Выйти из семьи
      </button>
    </Sheet>
  );
}

function OwnName() {
  const list = useList();
  const { screens, session } = useHome();
  const field = useId();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get("name")).trim();
        if (!name) return;
        setPerson(list, session.member, name);
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        screens.notify("Имя сохранено");
      }}
    >
      <label className="field-label" htmlFor={field}>
        Ваше имя
      </label>
      <div className="field-line">
        <input
          id={field}
          className="field"
          name="name"
          defaultValue={list.person(session.member)}
          maxLength={MAX_PERSON}
          autoComplete="off"
        />
        <button type="submit" className="primary">
          Сохранить
        </button>
      </div>
    </form>
  );
}

function Member({ member, devices }: { member: string; devices: FamilyDevice[] }) {
  const list = useList();
  const today = useToday();
  const { screens, session } = useHome();
  const isHead = useIsHead();
  const person = avatarOf(list, member);
  const isMe = member === session.member;
  const about = [member === session.family.head && "глава семьи", isMe && "это вы"];
  const note = about.filter(Boolean).join(", ");
  const status = ({ id, online, seenAt }: FamilyDevice) => {
    if (id === session.device) return "это устройство";
    return online ? "сейчас в сети" : `в сети ${ago(seenAt, today)}`;
  };
  return (
    <li>
      <div className="member">
        <Avatar {...person} />
        <span>
          {person.name}
          {note && <small>{note}</small>}
        </span>
        {isHead && !isMe && (
          <button
            type="button"
            className="link danger"
            aria-label={`Исключить: ${person.name}`}
            onClick={() => screens.open({ type: "exclude", member })}
          >
            Исключить
          </button>
        )}
      </div>
      {devices.map((device) => (
        <div key={device.id} className="device">
          <span>
            {device.label}
            <small>{status(device)}</small>
          </span>
          {device.id !== session.device && (isMe || (isHead && devices.length > 1)) && (
            <button
              type="button"
              className="link danger"
              aria-label={`Отключить: ${device.label}, ${person.name}`}
              onClick={() => screens.open({ type: "disconnect", device: device.id })}
            >
              Отключить
            </button>
          )}
        </div>
      ))}
    </li>
  );
}

/** People with their devices, the head first. */
export function membersOf(devices: readonly FamilyDevice[], head: string | null) {
  // Map.groupBy would do, but phones with Safari 17.3 or Chrome 116 do not have it.
  const members = new Map<string, FamilyDevice[]>();
  for (const device of devices) {
    const own = members.get(device.member);
    if (own) own.push(device);
    else members.set(device.member, [device]);
  }
  return [...members]
    .map(([member, own]) => ({ member, devices: own }))
    .sort((a, b) => Number(b.member === head) - Number(a.member === head));
}
