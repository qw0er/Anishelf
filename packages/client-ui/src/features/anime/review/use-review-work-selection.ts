import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiClientError } from "../../../shared/api/client.js";
import {
	metadataDetailQuery,
	metadataProvidersQuery,
	metadataSearchQuery,
	resolveMetadataReference,
} from "../metadata/public.js";
import { reportReviewFailure } from "./feedback.js";

export function useReviewWorkSelection({
	initialReference = null,
	onSelection,
	noticeId,
}: {
	initialReference?: { id: string } | null;
	onSelection(): void;
	noticeId: string;
}) {
	const { t } = useTranslation();
	const [reference, setReference] = useState(initialReference);
	const [search, setSearch] = useState("");
	const [searchPage, setSearchPage] = useState(1);
	const [searchProvider, setSearchProvider] = useState("");
	const [lookupValidation, setLookupValidation] = useState<string | null>(null);
	const providersQuery = useQuery(metadataProvidersQuery());
	const searchQuery = useQuery({
		...metadataSearchQuery(search, searchPage, searchProvider || undefined),
		enabled: search.length > 0,
	});
	const details = useQuery({
		...metadataDetailQuery(reference ?? { id: "" }),
		enabled: Boolean(reference),
	});

	function selectWork(value: typeof reference) {
		setLookupValidation(null);
		setReference(value);
		onSelection();
	}

	const lookup = useMutation({
		mutationFn: (value: string) => resolveMetadataReference(value),
		onSuccess: selectWork,
		onError: (error) => {
			if (error instanceof ApiClientError && error.code === "INVALID_REQUEST")
				setLookupValidation(t("review.invalidId"));
			else reportReviewFailure(noticeId, error);
		},
	});
	return {
		reference,
		searchProvider,
		providersQuery,
		changeSearchProvider: (provider: string) => {
			setSearchProvider(provider);
			setSearchPage(1);
		},
		search,
		searchPage,
		searchQuery,
		details,
		lookupValidation,
		lookupPending: lookup.isPending,
		selectWork,
		searchWorks: (value: string) => {
			setSearch(value);
			setSearchPage(1);
		},
		lookupWork: (value: string) => {
			setLookupValidation(null);
			lookup.mutate(value);
		},
		changeSearchPage: setSearchPage,
	};
}

export type ReviewWorkSelection = ReturnType<typeof useReviewWorkSelection>;
