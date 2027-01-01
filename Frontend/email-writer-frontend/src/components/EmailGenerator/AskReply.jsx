import React, { useRef, useState } from 'react';
import Glow from './Glow';
import { replyService } from '../../services/replyService';
import { useNotification } from '../../hooks/useNotification';
import { useAuth } from '../../hooks/useAuth';
import { copyToClipboard } from '../../utils/helpers';
import { reducedMotion } from '../../utils/motion';

// The email with each ask marked where it stands.
const Letter = ({ text, asks, picks }) => {
  const placed = asks
    .map((ask, index) => ({ ...ask, index }))
    .filter((ask) => ask.start != null)
    .sort((a, b) => a.start - b.start);
  const parts = [];
  let at = 0;
  // Followed by hand: going to #ask-N would add a step to Back for every tap.
  const show = (event, index) => {
    event.preventDefault();
    const ask = document.getElementById(`ask-${index}`);
    ask.scrollIntoView?.({ block: 'start' });
    ask.focus({ preventScroll: true });
  };
  placed.forEach(({ start, end, index }) => {
    parts.push(text.slice(at, start));
    parts.push(
      <a key={index} href={`#ask-${index}`} onClick={(event) => show(event, index)} data-n={index + 1}
         className={`mark mark-${index % 3}${index in picks ? ' done' : ''}`}>
        {text.slice(start, end)}
      </a>
    );
    at = end;
  });
  parts.push(text.slice(at));
  return <p className="letter-body">{parts}</p>;
};

// The answers live with the caller, so they outlast this screen being put away for a while.
const AskReply = ({ result, request, answers, onAnswers, onBack, onDrafts, deletedIds, canSave }) => {
  const { showSuccess, showError } = useNotification();
  const { user } = useAuth();
  // picks: ask index -> option index. typed: the reply once edited by hand, with the picks it started from.
  const { picks, typed, saved } = answers;
  const setTyped = (value) => onAnswers((before) => ({
    ...before, typed: value === null ? null : { text: value, from: before.typed?.from ?? before.picks }
  }));
  const setSaved = (value) => onAnswers((before) => ({ ...before, saved: value }));
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState(null); // the answer whose words are glowing
  const field = useRef(null);
  const { asks, leftOut = 0 } = result;

  const sentences = asks.flatMap((ask, i) => (i in picks ? [ask.options[picks[i]].sentence] : []));
  const signature = [result.signoff, user?.firstName].filter(Boolean).join('\n');
  const written = sentences.length
    ? [result.greeting, sentences.join(' '), signature].filter(Boolean).join('\n\n')
    : '';
  const reply = typed?.text ?? written;
  // Some asks come with no ready answer; those and any not listed can only be answered in the user's own words.
  const open = asks.filter((ask, i) => ask.options.length && !(i in picks)).length;
  const own = asks.filter((ask) => !ask.options.length).length + leftOut;
  // Taps never rewrite typed text, so say when an answer changed since typing began and the text does not show it.
  const changed = typed ? asks.filter((ask, i) => {
    if (picks[i] === typed.from[i]) return false;
    const now = ask.options[picks[i]]?.sentence;
    const before = ask.options[typed.from[i]]?.sentence;
    return (now && !typed.text.includes(now)) || (before && typed.text.includes(before));
  }).length : 0;
  let status = 'All answered';
  if (changed) status = `${changed === 1 ? '1 answer' : `${changed} answers`} changed after your edit. Check your reply.`;
  else if (open) status = `${open} still to answer`;
  else if (own) status = `${own} to answer in your own words`;
  const isSaved = saved !== null && saved.text === reply && !deletedIds?.has(saved.id);

  const pick = (ask, option) => {
    // Glow only where words appear: not when an answer is taken out or the reply was typed over.
    const adds = picks[ask] !== option && typed === null && !reducedMotion();
    setAdded(adds ? { ask, id: (added?.id ?? 0) + 1 } : null);
    onAnswers((before) => {
      const { [ask]: current, ...others } = before.picks;
      return { ...before, picks: current === option ? others : { ...others, [ask]: option } };
    });
  };

  // Where an answer's sentence starts in the written reply.
  const startOf = (ask) => asks.slice(0, ask).reduce(
      (at, { options }, i) => (i in picks ? at + options[picks[i]].sentence.length + 1 : at),
      result.greeting ? result.greeting.length + 2 : 0);

  const copy = async () => {
    try {
      await copyToClipboard(reply);
      showSuccess('Reply copied to clipboard!');
    } catch {
      showError('Failed to copy reply to clipboard');
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const { id } = await replyService.saveReply({
        emailSubject: request.subject,
        emailContent: request.emailContent,
        tone: request.tone,
        language: request.language,
        replyText: reply,
        summary: result.summary
      });
      setSaved({ id, text: reply });
      showSuccess('Reply saved successfully!');
    } catch {
      showError('Failed to save reply');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ask-reply">
      <section className="letter" aria-label="The email">
        <h2>{request.subject}</h2>
        <Letter text={request.emailContent} asks={asks} picks={picks} />
        {result.summary && <p className="letter-summary">In short: {result.summary}</p>}
        <button type="button" className="btn btn-on-paper" onClick={onBack}>Change the email</button>
      </section>

      {asks.length === 0 && !leftOut ? (
        <section className="answers">
          <h2>This email does not ask you anything directly.</h2>
          <button type="button" className="btn btn-primary" onClick={onDrafts}>Generate Replies</button>
        </section>
      ) : (
        <section className="answers">
          <h2>{asks.length === 1 ? '1 thing to answer' : `${asks.length} things to answer`}</h2>
          {asks.map((ask, i) => (
            <fieldset key={i} id={`ask-${i}`} tabIndex={-1} className="ask">
              <legend><span className={`swatch mark-${i % 3}`} data-n={i + 1} />{ask.question}</legend>
              {!ask.options.length && <p className="ask-note">No ready answer for this one. Write it into your reply.</p>}
              <div className="ask-options">
                {ask.options.map((option, j) => (
                  <button key={j} type="button" className="choice" aria-pressed={picks[i] === j}
                          onClick={() => pick(i, j)}>
                    {option.label}
                  </button>
                ))}
              </div>
            </fieldset>
          ))}

          {leftOut > 0 && (
            <p className="ask-note">
              The email asks {leftOut === 1 ? '1 more thing' : `${leftOut} more things`} not listed here.
              Read it through before you send.
            </p>
          )}

          <div className="your-reply">
            <label htmlFor="ask-reply">Your reply</label>
            <p className="reply-status" aria-live="polite">{status}</p>
            <div className="reply-box">
              <textarea id="ask-reply" ref={field} rows="9" value={reply} placeholder="Tap an answer above"
                        maxLength="10000" onChange={(e) => { setTyped(e.target.value); setAdded(null); }} />
              {added && added.ask in picks && (
                  <Glow key={added.id} field={field} text={reply} colour={added.ask % 3}
                        start={startOf(added.ask)} length={asks[added.ask].options[picks[added.ask]].sentence.length}
                        onDone={() => setAdded(null)} />
              )}
            </div>
            {typed !== null && (
              <button type="button" className="btn btn-secondary" onClick={() => setTyped(null)}>
                Rewrite from my answers
              </button>
            )}
            <button type="button" className="btn btn-primary btn-large" onClick={copy} disabled={!reply.trim()}>
              Copy reply
            </button>
            {canSave && (
              <button type="button" className="btn btn-secondary" onClick={save}
                      disabled={!reply.trim() || saving || isSaved}>
                {saving ? 'Saving...' : isSaved ? 'Saved' : 'Save reply'}
              </button>
            )}
            <button type="button" className="btn btn-link" onClick={onDrafts}>
              Generate three replies instead
            </button>
          </div>
        </section>
      )}
    </div>
  );
};

export default AskReply;
