import { CircleCheck, LoaderCircle, Plus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button, Card, Input } from "../../ui";
import { ApiError, type ShortLink } from "./api";
import { LinkActions } from "./LinkActions";
import { useCreateLink } from "./queries";
import { validateDestination } from "./validation";

export function CreateLink() {
  const [destination, setDestination] = useState("");
  const [fieldError, setFieldError] = useState<string>();
  const [serviceError, setServiceError] = useState<string>();
  const [created, setCreated] = useState<ShortLink>();
  const input = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const mutation = useCreateLink();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setFieldError(undefined);
    setServiceError(undefined);
    const invalid = validateDestination(destination);
    if (invalid) {
      setFieldError(invalid);
      input.current?.focus();
      return;
    }
    submitting.current = true;
    try {
      setCreated(await mutation.mutateAsync(destination));
      setDestination("");
    } catch (error) {
      if (error instanceof ApiError && error.code === "INVALID_URL") {
        setFieldError(error.message);
        input.current?.focus();
      } else {
        setServiceError(error instanceof ApiError ? error.message : "Could not create the link. Try again.");
      }
    } finally {
      submitting.current = false;
    }
  }

  return (
    <Card className="create-card" aria-labelledby="create-heading">
      <h2 id="create-heading">Create a short link</h2>
      <p className="section-description">Turn a long URL into something easier to share.</p>
      <form noValidate onSubmit={(event) => void submit(event)}>
        <label htmlFor="destination-url">Destination URL</label>
        <div className="create-controls">
          <Input
            id="destination-url" ref={input} name="url" type="text" inputMode="url" required
            placeholder="https://example.com/your-long-link" autoComplete="url" spellCheck={false}
            value={destination} readOnly={mutation.isPending}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? "destination-error" : undefined}
            onChange={(event) => {
              setDestination(event.target.value);
              setFieldError(undefined);
              setServiceError(undefined);
              setCreated(undefined);
            }}
          />
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? <LoaderCircle className="pending-icon" aria-hidden="true" /> : <Plus aria-hidden="true" />}
            {mutation.isPending ? "Shortening…" : "Shorten link"}
          </Button>
        </div>
        {fieldError && <p className="error-text" id="destination-error" role="alert">{fieldError}</p>}
        {serviceError && <p className="error-text" role="alert">{serviceError}</p>}
      </form>
      {created && (
        <div className="creation-result">
          <div className="min-w-0">
            <p className="success-label" role="status"><CircleCheck aria-hidden="true" /> Short link created</p>
            <p className="short-url">{created.shortUrl}</p>
          </div>
          <LinkActions key={created.shortCode} link={created} labeled />
        </div>
      )}
    </Card>
  );
}
