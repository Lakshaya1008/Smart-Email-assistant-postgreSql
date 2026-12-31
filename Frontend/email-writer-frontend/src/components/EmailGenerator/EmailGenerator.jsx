import React, { useRef, useState } from 'react';
import EmailForm from './EmailForm';
import EmailReplies from './EmailReplies';
import AskReply from './AskReply';
import ReplyPlaceholders from './ReplyPlaceholders';
import { emailService } from '../../services/emailService';
import { useNotification } from '../../hooks/useNotification';
import LoadingSpinner from '../Common/LoadingSpinner';

const GENERATING = 'Generating email replies...';
const NO_ANSWERS = { picks: {}, typed: null, saved: null };
// Both are built by the form, so their fields are in the same order.
const sameRequest = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const EmailGenerator = ({ deletedIds }) => {
  const { showError, showSuccess } = useNotification();
  const [loading, setLoading] = useState(''); // what is being waited for
  const [found, setFound] = useState(null); // the asks of the email that was read
  const [answers, setAnswers] = useState(NO_ANSWERS); // what was tapped and typed for those asks
  const [editing, setEditing] = useState(false); // the form is open again over an email already read
  const [replies, setReplies] = useState(null);
  const [lastRequest, setLastRequest] = useState(null);
  const [coldStart, setColdStart] = useState(false);
  const formRef = useRef(null);

  const wait = async (text, work) => {
    setLoading(text);
    const coldStartTimer = setTimeout(() => setColdStart(true), 7000);
    try {
      await work();
    } catch (error) {
      showError(error.message, 0); // stays until closed
    } finally {
      clearTimeout(coldStartTimer);
      setLoading('');
      setColdStart(false);
    }
  };

  const asking = !!found && !editing;

  // What was read and answered is replaced only once there is something to put in its place.
  const showForm = (read) => {
    setFound(read);
    setAnswers(NO_ANSWERS);
    setEditing(false);
  };

  // Nothing was changed, so go back to the answers rather than reading the email again.
  const returnToAnswers = (request) => {
    if (!found || !sameRequest(found.request, request)) return false;
    setEditing(false);
    return true;
  };

  const handleFindAsks = (request) => wait('Reading the email...', async () => {
    const result = await emailService.findAsks(request);
    setReplies(null);
    showForm({ id: Date.now(), result, request });
  });

  const handleGenerateReplies = (request) => wait(GENERATING, async () => {
    setReplies(null);
    const response = await emailService.generateReplies(request);
    showForm(null);
    setReplies(response);
    setLastRequest(request); // saving a reply records the email it answers
    showSuccess('Email replies generated successfully!');
  });

  const handleRegenerateReplies = () => {
    if (!lastRequest) return;
    const request = formRef.current.read();
    if (!request) {
      showError('Check the email form above, then regenerate.');
      return;
    }
    wait(GENERATING, async () => {
      const response = await emailService.regenerateReplies(request);
      setReplies(response);
      setLastRequest(request);
      showSuccess('New reply variations generated!');
    });
  };

  const handleClearReplies = () => {
    setReplies(null);
    setLastRequest(null);
  };

  const handleDrafts = () => {
    // The form is out of sight here, so say what it says if it sends nothing.
    const refusal = formRef.current.generate();
    if (refusal) showError(refusal);
  };

  return (
      <div className="email-generator">
        <h1 className="screen-title">{asking ? 'Answer it' : 'Answer an email'}</h1>

        <div hidden={asking}>
          <EmailForm ref={formRef} onFindAsks={handleFindAsks} onGenerate={handleGenerateReplies}
                     onReturn={returnToAnswers}
                     loading={!!loading} />
        </div>

        {loading && (
            <div className="generator-loading">
              <LoadingSpinner size="large" text={loading} />
              {coldStart && (
                  <p className="cold-start-message">
                    Still working. After a quiet spell the server can take a few minutes to wake up.
                  </p>
              )}
            </div>
        )}

        {loading === GENERATING && <ReplyPlaceholders />}

        {asking && !loading && (
            <AskReply key={found.id} result={found.result} request={found.request}
                      answers={answers} onAnswers={setAnswers}
                      onBack={() => setEditing(true)} onDrafts={handleDrafts} deletedIds={deletedIds} />
        )}

        {replies && !loading && (
            <EmailReplies
                replies={replies}
                originalEmail={lastRequest}
                onRegenerate={handleRegenerateReplies}
                onClear={handleClearReplies}
                canRegenerate={!!lastRequest}
                loading={!!loading}
                deletedIds={deletedIds}
            />
        )}
      </div>
  );
};

export default EmailGenerator;
