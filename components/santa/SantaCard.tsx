'use client';

import { useEffect, useState } from 'react';
import santa from '@/data/killing-santa.json';
import styles from '@/app/killing-santa/killing-santa.module.css';

const text = santa.card;
// 가속을 켜라고 안내한 적이 있는 브라우저인지 — 나중에 "다시 끄세요"를 알려 주기 위해 남긴다
const WARNED_KEY = 'gdevfc_santa_accel_warned';
const DISMISS_KEY = 'gdevfc_santa_card_closed';

export type Gpu = 'unknown' | 'hardware' | 'software' | 'none';

/** 브라우저가 3D 를 그래픽카드로 그리는지, CPU 로 흉내 내는지 (가속이 꺼져 있으면 후자) */
export function detectGpu(): Gpu {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return 'none';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (/swiftshader|basic render|llvmpipe|software|softpipe/i.test(renderer)) return 'software';
    return 'hardware';
  } catch {
    return 'unknown';
  }
}

type Browser = keyof typeof text.browsers;

function detectBrowser(): Browser {
  const ua = navigator.userAgent;
  if (/Whale\//.test(ua)) return 'whale';
  if (/Edg\//.test(ua)) return 'edge';
  if (/Firefox\//.test(ua)) return 'firefox';
  if (/Chrome\//.test(ua)) return 'chrome';
  return 'other';
}

function flag(key: string, set?: boolean) {
  try {
    if (set) window.localStorage.setItem(key, '1');
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/**
 * 산타의 카드 — 게임이 느릴 때를 위한 안내.
 *
 * 이 게임은 3D 라서 브라우저의 "그래픽 가속"이 꺼져 있으면 초당 몇 프레임밖에 안 나온다
 * (서버와는 상관없다). 그런 브라우저를 알아채서 켜는 방법을 알려 주고, 켜고 돌아온 사람에게는
 * 게임이 끝난 뒤 다시 꺼서 원래대로 돌려놓으라고 알려 준다.
 */
export default function SantaCard({ gpu, finished }: { gpu: Gpu; finished: boolean }) {
  const [browser, setBrowser] = useState<Browser>('other');
  const [warned, setWarned] = useState(false);
  const [closed, setClosed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setBrowser(detectBrowser());
    setClosed(flag(DISMISS_KEY));
    setWarned(gpu === 'software' ? flag(WARNED_KEY, true) : flag(WARNED_KEY));
  }, [gpu]);

  if (gpu === 'unknown') return null;

  const how = text.browsers[browser];
  const slow = gpu === 'software' || gpu === 'none';
  // 가속을 켜고 돌아온 사람 — 끝나면 다시 끄라고 알려 준다
  const turnedOn = gpu === 'hardware' && warned;

  async function copy() {
    try {
      await navigator.clipboard.writeText(how.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* 주소는 카드에 적혀 있으므로 직접 입력하면 된다 */
    }
  }

  if (!slow && !turnedOn) {
    // 문제없는 브라우저 — 접어 둔 작은 쪽지만
    if (closed) return null;
    return (
      <aside className={`${styles.card} ${styles.cardSmall}`} aria-label={text.label}>
        <span className={styles.cardHolly} aria-hidden="true" />
        <p className={styles.cardBody}>
          <b>{text.tipTitle}</b> {text.tip}
        </p>
        <button
          type="button"
          className={styles.cardClose}
          onClick={() => {
            flag(DISMISS_KEY, true);
            setClosed(true);
          }}
          aria-label={text.close}
        >
          ✕
        </button>
      </aside>
    );
  }

  return (
    <aside className={`${styles.card} ${slow ? styles.cardWarn : ''}`} aria-label={text.label} role={slow ? 'alert' : undefined}>
      <span className={styles.cardHolly} aria-hidden="true" />
      <span className={styles.cardStamp} aria-hidden="true">
        {slow ? text.stampSlow : text.stampReady}
      </span>
      <p className={styles.cardTo}>{text.to}</p>

      {slow ? (
        <>
          <h3 className={styles.cardTitle}>{text.slowTitle}</h3>
          <p className={styles.cardBody}>{gpu === 'none' ? text.noneLead : text.slowLead}</p>
          {how.address ? (
            <ol className={styles.cardSteps}>
              <li>
                {text.stepAddress}
                <span className={styles.cardAddress}>
                  <code>{how.address}</code>
                  <button type="button" onClick={copy}>
                    {copied ? text.copied : text.copy}
                  </button>
                </span>
              </li>
              <li>
                <b>“{how.option}”</b> {text.stepOn}
              </li>
              <li>{text.stepRestart}</li>
            </ol>
          ) : (
            <p className={styles.cardBody}>{how.option}</p>
          )}
          <p className={styles.cardAfter}>
            <span aria-hidden="true">✦</span> {text.after}
          </p>
        </>
      ) : (
        <>
          <h3 className={styles.cardTitle}>{finished ? text.offTitle : text.readyTitle}</h3>
          <p className={styles.cardBody}>{finished ? text.offLead : text.readyLead}</p>
          <p className={styles.cardAfter}>
            <span aria-hidden="true">✦</span> {how.address ? `${how.address} → “${how.option}”` : how.option}
          </p>
        </>
      )}

      <p className={styles.cardTip}>
        <b>{text.tipTitle}</b> {text.tip}
      </p>
      <p className={styles.cardFrom}>{text.from}</p>
    </aside>
  );
}
