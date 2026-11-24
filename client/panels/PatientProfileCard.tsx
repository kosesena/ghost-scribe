// Patient profile card (design 12.13; Req 11.22, 3.9). Read-only: it shows the open record's name, age,
// medications and allergies in the record panel's wording, plus a portrait. It holds no domain logic
// and imports no three code: the room passes `portraitUrl` (a data URL drawn by the scene); the flat
// view and any failed render pass none, and a plain CSS silhouette stands in.
export interface PatientProfileCardProps {
  name: string;
  age: number;
  /** "name dose" strings from the record. */
  medications: string[];
  /** "substance (reaction)" strings from the record. */
  allergies: string[];
  portraitUrl?: string;
}

export function PatientProfileCard({ name, age, medications, allergies, portraitUrl }: PatientProfileCardProps) {
  return (
    <section aria-label="Patient profile" className="panel panel-profile gs-profile">
      {portraitUrl ? (
        <img className="gs-portrait" src={portraitUrl} alt={`Portrait of ${name}`} width={56} height={56} />
      ) : (
        <span className="gs-portrait gs-silhouette" aria-hidden="true" />
      )}
      <div>
        <h2>
          {name}, {age}
        </h2>
        <p>Medications: {medications.length ? medications.join(", ") : "none"}</p>
        <p>Allergies: {allergies.length ? allergies.join(", ") : "none"}</p>
      </div>
    </section>
  );
}
