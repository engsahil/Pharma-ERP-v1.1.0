import { Button, Logo, Wordmark } from './components';

export function EntryScreen({ onEnter }: { onEnter: () => void }) {
  return <main className="entry-screen">
    <section className="entry-artwork" aria-label="Pharmacy environment">
      <img src="/images/pharmacy-entry.jpg" alt="Pharmacist in a clean pharmacy"/>
      <div className="entry-artwork-shade"/>
      <div className="entry-artwork-brand"><Logo size={34} light/><Wordmark light/></div>
      <p>Pharmacy operations, clearly organized.</p>
    </section>
    <section className="entry-panel">
      <div className="entry-panel-brand"><Logo size={42}/><Wordmark/></div>
      <div className="entry-panel-content">
        <span>Pharma360 ERP</span>
        <h1>Welcome to Pharma360</h1>
        <Button variant="dark" icon="arrow" onClick={onEnter}>Open Pharma360</Button>
      </div>
    </section>
  </main>;
}
