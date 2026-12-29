import { Icon } from './components';

export function AccessExpired() {
  return (
    <div className="access-expired" role="alert">
      <div className="access-expired-card">
        <span className="access-expired-icon"><Icon name="alert" size={26}/></span>
        <p className="access-expired-eyebrow">ERROR</p>
        <h1 className="access-expired-title">Your free access time has expired.</h1>
        <p className="access-expired-text">Your authorized access period has expired and your application is currently unavailable.</p>
        <p className="access-expired-text">Please contact your support team for assistance.</p>
        <p className="access-expired-support">Official Support: <a href="mailto:officialservixa@gmail.com">officialservixa@gmail.com</a></p>
        <p className="access-expired-fine">For any technical issues or assistance, please report your issue to our official support email.</p>
      </div>
    </div>
  );
}
