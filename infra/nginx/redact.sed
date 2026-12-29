# The address of a request may carry an invite or a sign-in code; the reason of the error stays.
s/, request: ".*, upstream: "\([a-z]*:\/\/[^\/"]*\).*/, upstream: "\1"/
s/, request: ".*//
