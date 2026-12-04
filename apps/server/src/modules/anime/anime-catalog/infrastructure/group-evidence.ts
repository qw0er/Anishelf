import { sql } from "drizzle-orm";
import type { ReviewGroupCandidate } from "../domain/review-groups.js";
import {
	catalogReviews,
	catalogReviewsResultEvidenceInputsElements as elements,
	catalogReviewsResultEvidenceInputs as inputs,
	catalogReviewsResultEvidenceParts as parts,
	catalogReviewsResultEvidenceRawEpisodes as rawEpisodes,
	catalogReviewsResultEvidenceSeasons as seasons,
	catalogReviewsResultEvidenceSelectedEpisodes as selectedEpisodes,
	catalogReviewsResultEvidenceTitleSources as titleSources,
	catalogReviewsResultEvidenceYears as years,
} from "./schema.js";

function evidenceValues(
	table:
		| typeof seasons
		| typeof parts
		| typeof years
		| typeof rawEpisodes
		| typeof selectedEpisodes,
) {
	return sql`(select json_group_array(${table.value}) from ${table} where ${table.parentId} = ${catalogReviews.id})`;
}

export function reviewGroupEvidenceColumns() {
	return {
		numbers:
			sql`case when ${catalogReviews.resultEvidenceSelectedEpisodesPresent}
				then ${evidenceValues(selectedEpisodes)} else ${evidenceValues(rawEpisodes)} end`.mapWith(
				(value): string[] => JSON.parse(value),
			),
		seasons: evidenceValues(seasons).mapWith((value): string[] =>
			JSON.parse(value),
		),
		parts: evidenceValues(parts).mapWith((value): string[] =>
			JSON.parse(value),
		),
		years: evidenceValues(years).mapWith((value): string[] =>
			JSON.parse(value),
		),
		titles:
			sql`case when ${catalogReviews.resultEvidenceTitleSourcesPresent} then (
				select json_group_array(json_object('title', ${titleSources.title}, 'mode', ${titleSources.mode}, 'distance', ${titleSources.distance}) order by ${titleSources.ordinalIndex})
				from ${titleSources}
				where ${titleSources.parentId} = ${catalogReviews.id}
					and ${titleSources.mode} in ('basename', 'ancestor')
			) else (
				select json_group_array(json_object('title', ${elements.value}, 'mode', ${inputs.mode}, 'distance', 0) order by ${inputs.ordinalIndex} desc, ${elements.ordinalIndex})
				from ${inputs} inner join ${elements} on ${elements.parentId} = ${inputs.rowId}
				where ${inputs.parentId} = ${catalogReviews.id}
					and ${inputs.mode} in ('basename', 'ancestor') and ${elements.kind} = 'title'
			) end`.mapWith((value): ReviewGroupCandidate["titles"] =>
				JSON.parse(value),
			),
	};
}
