# @workspace/api-client-react

Auto-generated React Query hooks for every Opseron API endpoint. Generated from the OpenAPI spec in `lib/api-spec/`.

## Usage

```tsx
import {
  useListLeads,
  useCreateLead,
  useUpdateLead,
  useDeleteLead,
  getListLeadsQueryKey,
} from "@workspace/api-client-react";

// In a component:
const { data: leads, isLoading } = useListLeads({ status: "new" });

const createLead = useCreateLead({
  mutation: {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: getListLeadsQueryKey() }),
  },
});

createLead.mutate({ data: { companyName: "Acme", contactName: "John" } });
```

## Structure

```
src/
├── generated/
│   ├── api.ts          # All hooks + fetch functions
│   └── api.schemas.ts  # All TypeScript types
├── custom-fetch.ts     # Axios-based fetch with auth headers
└── index.ts            # Re-exports everything
```

## Regenerating

After changing the OpenAPI spec in `lib/api-spec/`:

```bash
cd lib/api-client-react
pnpm run generate
```

## Configuration

Set the API base URL before using any hooks:

```ts
import { setBaseUrl, setAuthTokenGetter } from "@workspace/api-client-react";

setBaseUrl("https://api.opseron.com");
setAuthTokenGetter(() => localStorage.getItem("token") ?? "");
```
