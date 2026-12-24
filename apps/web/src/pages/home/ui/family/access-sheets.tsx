import { useState } from "react";
import { personName } from "../../lib/words";
import { useHome, useIsHead, useList } from "../../model/home-context";
import { Avatar, avatarOf } from "../avatar/avatar";
import { Sheet, useSheet } from "../sheet/sheet";
import { membersOf } from "./family-sheet";
import { Question } from "./question";

export function ExcludeSheet({ member }: { member: string }) {
  const list = useList();
  const { client } = useHome();
  const { close } = useSheet();
  return (
    <Question
      title="Исключить?"
      yes="Исключить"
      danger
      onYes={async () => {
        await client.revokeMember(member);
        close();
      }}
    >
      <b>{personName(list, member)}</b> больше не получит новых данных. Список на устройствах
      участника сотрётся, когда они выйдут в интернет. Прошлые покупки останутся в истории.
    </Question>
  );
}

export function DisconnectSheet({ device: id }: { device: string }) {
  const list = useList();
  const { client, session } = useHome();
  const { close } = useSheet();
  const device = session.devices.find((other) => other.id === id);
  return (
    <Question
      title="Отключить?"
      yes="Отключить"
      danger
      onYes={async () => {
        await client.revokeDevice(id);
        close();
      }}
    >
      {device && (
        <b>
          {device.label}, {personName(list, device.member)}.{" "}
        </b>
      )}
      Новые данные туда больше не придут. Сохранённое на устройстве сотрётся, когда оно выйдет в
      интернет.
    </Question>
  );
}

export function LeaveSheet() {
  const { client, screens, session } = useHome();
  const isHead = useIsHead();
  const { close } = useSheet();
  const others = session.devices.filter(({ id }) => id !== session.device);
  const isMine = ({ member }: { member: string }) => member === session.member;

  // Without a head nobody could invite or exclude.
  if (isHead && others.length > 0 && !others.some(isMine)) {
    return (
      <Sheet label="Сначала передайте роль">
        <p>
          Вы глава семьи, и это ваше последнее устройство. Без главы никто не сможет приглашать и
          исключать.
        </p>
        <button
          type="button"
          className="primary wide"
          onClick={() => screens.open({ type: "head" })}
        >
          Передать роль главы
        </button>
        <button type="button" className="secondary wide" onClick={close}>
          Отмена
        </button>
      </Sheet>
    );
  }
  return (
    <Question title="Выйти?" yes="Выйти" danger onYes={() => client.leave()}>
      {others.length === 0
        ? "Это последнее устройство семьи. Вернуться можно будет только с помощью администратора сервера."
        : "Список сотрётся с этого устройства. Чтобы вернуться, понадобится новое приглашение."}
    </Question>
  );
}

export function HeadSheet() {
  const list = useList();
  const { client, screens, session } = useHome();
  const [heir, setHeir] = useState<string>();
  const { close } = useSheet();
  if (heir !== undefined) {
    const name = personName(list, heir);
    return (
      <Question
        title="Передать роль?"
        yes="Передать"
        onYes={async () => {
          await client.setHead(heir);
          close();
          screens.notify(`${name}: теперь глава семьи`);
        }}
      >
        Главой станет <b>{name}</b>: сможет приглашать и исключать участников. У вас этих прав
        больше не будет, вернуть их сможет только новый глава.
      </Question>
    );
  }
  const others = membersOf(session.devices, null).filter(({ member }) => member !== session.member);
  return (
    <Sheet label="Кто станет главой?">
      {others.map(({ member }) => (
        <button
          key={member}
          type="button"
          className="secondary wide heir"
          onClick={() => setHeir(member)}
        >
          <Avatar {...avatarOf(list, member)} />
          {personName(list, member)}
        </button>
      ))}
    </Sheet>
  );
}
