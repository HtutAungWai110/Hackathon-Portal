import { useQuery } from '@tanstack/react-query';
import {
  hackathonKeys,
  listHackathonParticipants,
} from './hackathon-api';

/**
 * The accepted participants of one event. Only enabled once the event is
 * known to be public, because the endpoint answers 404 for a draft or a
 * cancelled event.
 */
export function useHackathonParticipants(id: string, enabled: boolean) {
  return useQuery({
    queryKey: hackathonKeys.participants(id),
    queryFn: () => listHackathonParticipants(id),
    enabled: enabled && id.length > 0,
    retry: false,
    staleTime: 60_000,
  });
}
