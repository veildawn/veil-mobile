import type { ModelRoute, PairedHost, Upload, VeilHostTransport, VeilThread } from './transport.ts';

type Submission = {
  host: PairedHost; thread: VeilThread; text: string; requestId: string; files: Upload[];
  route?: ModelRoute; created: (thread: VeilThread) => void;
};

// The mobile gateway requires separate creation and send commands. Promote the
// draft after the first acknowledgement so retries only repeat the missing step.
export async function submitMessage(transport: VeilHostTransport, submission: Submission) {
  const { host, thread, text, requestId, files, created, route } = submission;
  let { id } = thread;
  if (host.canSend === false || (files.length && (!host.canManage || !transport.sendTurn))) {
    throw new Error('Send unavailable');
  }
  if (!id) {
    if (!host.canCreate || !thread.projectId || !route || !transport.createThread) throw new Error('Creation unavailable');
    id = await transport.createThread(host.id, thread.projectId, '', route.instanceId, route.model, requestId, route.effort ?? '');
    if (!id) throw new Error('Missing thread');
    created({ ...thread, id, driver: route.driver });
  }
  // The account, model and effort are already saved on the thread.
  if (files.length && transport.sendTurn) await transport.sendTurn(host.id, id, text, requestId, {}, files);
  else await transport.send(host.id, id, text, requestId);
}
